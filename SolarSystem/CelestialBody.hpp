#pragma once
#include "../glad/gl.h"
#include <glm/glm.hpp>
#include <glm/gtc/matrix_transform.hpp>
#include <glm/gtc/constants.hpp>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <memory>
#include <vector>
#include <string>
#include "AstronomicalData.hpp"
#include "Geometry.hpp"
#include "Shader.hpp"
#include "Texture.hpp"

// How a body is shaded. The values must stay in sync with the constants at the
// top of base.vert and base.frag.
enum class BodyType : int {
    Planet  = 0,  // lit by the Sun, textured
    Sun     = 1,  // emissive photosphere with overexposed glare
    Ring    = 2,  // annulus carved out of a quad, receives the parent's shadow
    Sky     = 3,  // background star sphere, unlit at infinity
    SunGlow = 4,  // radial solar corona and glare halo
    CometTail = 5 // additive coma and tail, a quad facing the camera
};

class CelestialBody {
private:
    struct LazyTexture {
        std::string path;
        bool srgb = true;
        bool failed = false;
        std::unique_ptr<Texture> map;

        LazyTexture(std::string p = {}, bool isSrgb = true) : path(std::move(p)), srgb(isSrgb) {}

        bool resident() const { return map != nullptr; }

        // Loads from disk once; a missing file is not retried every frame.
        bool ensure() {
            if (map || failed || path.empty()) return false;
            auto loaded = std::make_unique<Texture>(path, srgb);
            if (loaded->ID == 0) {
                failed = true;
                return false;
            }
            map = std::move(loaded);
            return true;
        }

        void evict() { map.reset(); }
    };

    std::string name;
    LazyTexture texture;
    glm::vec3 tint{0.99f, 0.99f, 0.97f};   // orbit & beacon colour, independent of residency
    uint64_t lastUsedFrame = 0;
    bool permanent = false;                // Sun, sky, rings: never evicted
    Geometry* geometry;
    float orbitRadius;
    float orbitalSpeed;
    float rotationSpeed;
    float axialTilt;
    float scale;
    double orbitAngle    = 0.0;
    double rotationAngle = 0.0;

    // Set by SolarSystem from the ephemeris and the IAU models; when present they
    // replace the built-in Kepler orbit and tilt + spin.
    bool hasEphemerisOffset = false;
    glm::dvec3 ephemerisOffset{0.0};   // from the parent, world axes, km
    bool hasPole = false;
    bool airless = false;            // shaded as regolith (Lommel-Seeliger), not Lambert
    LazyTexture clouds{{}, false};   // Earth's cloud cover, drawn over its surface
    LazyTexture night{{}, true};     // Earth's city lights, on the dark side
    glm::vec3 atmosphere{0.0f};      // limb haze colour x strength, 0 = no air
    float limbSoftness = 0.0f;       // air above the radius that dims sunlight, over the radius
    // Rings: where the texture starts and below which the ring is dust, as fractions of the
    // outer radius (the quad's half width).
    float ringInner = 0.5f, ringDustBelow = 0.0f;
    glm::dmat3 bodyFrame{1.0};         // mesh axes to world, with the spin
    glm::dmat3 equatorFrame{1.0};      // same without the spin: the frame rings and tilted moons use
    glm::vec3 shape{1.0f};             // per-axis radius over `scale`, mesh axes
    Astro::KeplerianBasis orbitBasis{};
    BodyType type = BodyType::Planet;
    bool tiltChildren = true;
    bool navigable    = true;

    // The real measurements this node was built from, kept so the HUD can show
    // them. Null for the rings and the star sphere, which are not real bodies.
    const Astro::BodyData* data = nullptr;

    // Exact heliocentric state in double precision so 10-billion-km orbits never
    // quantise small bodies or camera motion in float32.
    glm::dvec3 exactPosition{0.0};
    glm::mat3  exactOrientation{1.0f};

    // Render-space state (shifted so the focused target sits at the origin).
    glm::vec3 worldPosition{0.0f};
    glm::mat4 modelMatrix{1.0f};
    glm::mat3 normalMatrix{1.0f};

    CelestialBody* parent;
    std::vector<CelestialBody*> satellites;

    static double wrapAngle(double angle) {
        angle = std::fmod(angle, glm::two_pi<double>());
        if (angle < 0.0) angle += glm::two_pi<double>();
        return angle;
    }

    void beginFaceCulling() const {
        if (type == BodyType::Sky)       glCullFace(GL_FRONT);
        else if (type == BodyType::Ring) glDisable(GL_CULL_FACE);
    }

    void endFaceCulling() const {
        if (type == BodyType::Sky)       glCullFace(GL_BACK);
        else if (type == BodyType::Ring) glEnable(GL_CULL_FACE);
    }

public:
    CelestialBody(std::string bodyName, std::string texPath, Geometry* bodyGeometry,
                   float radius, float orbitSpeed, float spinSpeed, float tilt, float size,
                   bool srgb = true)
        : name(std::move(bodyName)), texture{std::move(texPath), srgb}, geometry(bodyGeometry),
          orbitRadius(radius), orbitalSpeed(orbitSpeed), rotationSpeed(spinSpeed),
          axialTilt(tilt), scale(size), parent(nullptr) {}

    CelestialBody(const CelestialBody&)            = delete;
    CelestialBody& operator=(const CelestialBody&) = delete;

    const std::string& getName() const { return name; }
    float getOrbitRadius() const { return orbitRadius; }
    float getScale() const { return scale; }
    Texture* getTexture() const { return texture.map.get(); }
    const glm::vec3& getTint() const { return tint; }
    void setTint(const glm::vec3& color) { tint = color; }

    bool hasResidentTextures() const { return texture.resident() || clouds.resident() || night.resident(); }
    bool isPermanent() const { return permanent; }
    void setPermanent(bool value) { permanent = value; }
    uint64_t getLastUsedFrame() const { return lastUsedFrame; }
    void markUsed(uint64_t frame) { lastUsedFrame = frame; }

    bool ensureSurfaceTexture() {
        if (!texture.ensure()) return false;
        tint = texture.map->tint;
        return true;
    }
    bool ensureCloudsTexture() { return clouds.ensure(); }
    bool ensureNightTexture()  { return night.ensure(); }

    void evictTextures() {
        if (permanent) return;
        texture.evict();
        clouds.evict();
        night.evict();
    }

    CelestialBody* getParent() const { return parent; }
    const std::vector<CelestialBody*>& getSatellites() const { return satellites; }

    void addSatellite(CelestialBody* satellite) {
        satellite->parent = this;
        satellites.push_back(satellite);
    }

    void update(double julianCenturies, float deltaTime, const glm::dmat4& parentMatrix = glm::dmat4(1.0)) {
        rotationAngle = wrapAngle(rotationAngle + static_cast<double>(rotationSpeed) * deltaTime);

        glm::dvec3 relPosition(0.0);
        if (hasEphemerisOffset) {
            relPosition = ephemerisOffset;
        } else if (data != nullptr && data->orbit.a0 > 0.0) {
            orbitBasis = Astro::evaluateKeplerianBasis(data->orbit, julianCenturies);
            orbitBasis.P_world = glm::dmat3(parentMatrix) * orbitBasis.P_world;
            orbitBasis.Q_world = glm::dmat3(parentMatrix) * orbitBasis.Q_world;
            relPosition = glm::dmat3(parentMatrix) * Astro::evaluateOrbitVertex(orbitBasis, orbitBasis.E_rad);
        } else if (orbitRadius > 0.0f) {
            orbitAngle = wrapAngle(orbitAngle + static_cast<double>(orbitalSpeed) * deltaTime);
            glm::dmat4 fallbackOrbit(1.0);
            fallbackOrbit = glm::rotate(fallbackOrbit, orbitAngle, glm::dvec3(0.0, 1.0, 0.0));
            fallbackOrbit = glm::translate(fallbackOrbit, glm::dvec3(static_cast<double>(orbitRadius), 0.0, 0.0));
            relPosition = glm::dmat3(parentMatrix) * glm::dvec3(fallbackOrbit[3]);
        }

        // Offsets are in world axes, so only the parent's position is inherited, never its tilt.
        exactPosition = glm::dvec3(parentMatrix[3]) + relPosition;
        const glm::dmat4 positionMatrix = glm::translate(glm::dmat4(1.0), exactPosition);

        // Bodies without an IAU model: tilting about -X leans the pole toward world -Z
        // (ecliptic longitude 90 deg), where Earth's north pole points.
        // Rings lie in the parent's equator, the sky in the galactic frame its matrix
        // carries: the only orientations inherited.
        const glm::dmat4 tiltedMatrix = hasPole
            ? positionMatrix * glm::dmat4(equatorFrame)
            : (type == BodyType::Ring || type == BodyType::Sky)
            ? positionMatrix * glm::dmat4(glm::dmat3(parentMatrix))
            : glm::rotate(positionMatrix, static_cast<double>(axialTilt), glm::dvec3(-1.0, 0.0, 0.0));

        const glm::dmat4 spinMatrix = hasPole
            ? positionMatrix * glm::dmat4(bodyFrame)
            : glm::rotate(tiltedMatrix, rotationAngle, glm::dvec3(0.0, 1.0, 0.0));

        exactOrientation = glm::mat3(spinMatrix);
        normalMatrix     = glm::transpose(glm::inverse(exactOrientation * glm::mat3(glm::scale(glm::mat4(1.0f), shape))));
        applyOrigin(glm::dvec3(0.0), false);

        const glm::dmat4 childMatrix = tiltChildren ? tiltedMatrix : positionMatrix;

        for (CelestialBody* satellite : satellites) {
            satellite->update(julianCenturies, deltaTime, childMatrix);
        }
    }

    void update(float deltaTime, const glm::dmat4& parentMatrix = glm::dmat4(1.0)) {
        update(0.0, deltaTime, parentMatrix);
    }

    // Shifts render-space coordinates so the focused target sits at (0,0,0),
    // keeping float32 vertex and camera math jitter-free at any orbit radius.
    void applyOrigin(const glm::dvec3& origin, bool recurse = true) {
        worldPosition = glm::vec3(exactPosition - origin);
        modelMatrix   = glm::translate(glm::mat4(1.0f), worldPosition)
                      * glm::mat4(exactOrientation)
                      * glm::scale(glm::mat4(1.0f), scale * shape);

        if (!recurse) return;
        for (CelestialBody* satellite : satellites) {
            satellite->applyOrigin(origin);
        }
    }

    void setEphemerisOffset(const glm::dvec3& offset, const Astro::KeplerianBasis& basis) {
        hasEphemerisOffset = true;
        ephemerisOffset = offset;
        orbitBasis = basis;
    }
    void setPole(const glm::dmat3& body, const glm::dmat3& equator) {
        hasPole = true;
        bodyFrame = body;
        equatorFrame = equator;
    }
    // Triaxial radii along the mesh axes, km; `scale` becomes the largest.
    void setAirless(bool value) { airless = value; }
    void setClouds(std::string path) { clouds.path = std::move(path); clouds.failed = false; }
    void setNight(std::string path) { night.path = std::move(path); night.failed = false; }
    void setAtmosphere(const glm::vec3& haze) { atmosphere = haze; }
    void setLimbSoftness(float fraction) { limbSoftness = fraction; }
    void setRingProfile(float inner, float dustBelow) { ringInner = inner; ringDustBelow = dustBelow; }

    void setRadii(const glm::vec3& radii) {
        scale = std::max(radii.x, std::max(radii.y, radii.z));
        shape = radii / scale;
    }
    const Astro::KeplerianBasis& getOrbitBasis() const { return orbitBasis; }

    bool isTransparent() const { return type == BodyType::Ring; }

    void drawSelf(const UniformLocations& locs) const {
        glUniformMatrix4fv(locs.model, 1, GL_FALSE, &modelMatrix[0][0]);
        glUniformMatrix3fv(locs.normalMatrix, 1, GL_FALSE, &normalMatrix[0][0]);
        glUniform1i(locs.bodyType, static_cast<int>(type));

        if (type == BodyType::Ring && parent != nullptr) {
            glUniform3fv(locs.parentCenter, 1, &parent->worldPosition[0]);
            glUniform1f(locs.parentRadius, parent->scale);
            glUniform1f(locs.parentPolarRadius, parent->scale * parent->shape.y);   // mesh +Y = pole
            glUniform1f(locs.ringInner, ringInner);
            glUniform1f(locs.ringDustBelow, ringDustBelow);
        }

        // Dynamic Eclipse Shadow Casters
        glm::vec3 casterPos[8];
        float casterRadius[8];
        float casterSoft[8];
        int casterCount = 0;

        if (type == BodyType::Planet && parent != nullptr) {
            if (parent->type == BodyType::Sun) {
                for (const CelestialBody* sat : satellites) {
                    if (sat->isNavigable() && casterCount < 8) {
                        casterPos[casterCount] = sat->getWorldPosition();
                        casterRadius[casterCount] = sat->getScale();
                        casterSoft[casterCount] = sat->limbSoftness;
                        casterCount++;
                    }
                }
            } else {
                // The planet, then the other moons: mutual eclipses, a moon's shadow on its neighbour.
                casterPos[0] = parent->getWorldPosition();
                casterRadius[0] = parent->getScale();
                casterSoft[0] = parent->limbSoftness;
                casterCount = 1;
                for (const CelestialBody* sat : parent->satellites) {
                    if (sat != this && sat->isNavigable() && casterCount < 8) {
                        casterPos[casterCount] = sat->getWorldPosition();
                        casterRadius[casterCount] = sat->getScale();
                        casterSoft[casterCount] = sat->limbSoftness;
                        casterCount++;
                    }
                }
            }
        }

        glUniform1i(locs.shadowCasterCount, casterCount);
        glUniform1f(locs.airless, (type == BodyType::Planet && airless) ? 1.0f : 0.0f);
        glUniform1f(locs.casterHasAtmosphere,
                    (type == BodyType::Planet && parent != nullptr && parent->name == "Earth") ? 1.0f : 0.0f);
        if (casterCount > 0) {
            glUniform3fv(locs.shadowCasterPos, casterCount, &casterPos[0][0]);
            glUniform1fv(locs.shadowCasterRadius, casterCount, &casterRadius[0]);
            glUniform1fv(locs.shadowCasterSoft, casterCount, &casterSoft[0]);
        }

        // A planet with rings: their plane and texture, so base.frag can shade their shadow.
        float ringRadius = 0.0f;
        if (type == BodyType::Planet) {
            for (const CelestialBody* sat : satellites) {
                if (sat->type != BodyType::Ring || !sat->texture.map) continue;
                const glm::vec3 ringNormal = sat->exactOrientation[1];
                glUniform3fv(locs.ringCenter, 1, &worldPosition[0]);
                glUniform3fv(locs.ringNormal, 1, &ringNormal[0]);
                ringRadius = sat->scale;
                glUniform1f(locs.ringInner, sat->ringInner);
                sat->texture.map->bind(1);
            }
        }
        glUniform1f(locs.ringOuterRadius, ringRadius);

        glUniform1f(locs.hasClouds, clouds.map ? 1.0f : 0.0f);
        if (clouds.map) clouds.map->bind(2);
        glUniform1f(locs.hasNight, night.map ? 1.0f : 0.0f);
        if (night.map) night.map->bind(3);
        const glm::vec3 pole = glm::normalize(exactOrientation[1]);   // mesh +Y = north
        glUniform3fv(locs.bodyPole, 1, &pole[0]);
        const glm::vec3 haze = (type == BodyType::Planet) ? atmosphere : glm::vec3(0.0f);
        glUniform3fv(locs.atmoColor, 1, &haze[0]);

        if (texture.map) {
            texture.map->bind(0);
        } else {
            glActiveTexture(GL_TEXTURE0);
            glBindTexture(GL_TEXTURE_2D, Texture::fallbackId());
        }

        beginFaceCulling();
        geometry->draw();
        endFaceCulling();
    }

    void drawOpaque(const UniformLocations& locs) const {
        if (!isTransparent()) {
            drawSelf(locs);
        }

        for (const CelestialBody* satellite : satellites) {
            satellite->drawOpaque(locs);
        }
    }

    void collectTransparent(std::vector<CelestialBody*>& out) {
        if (isTransparent()) out.push_back(this);

        for (CelestialBody* satellite : satellites) {
            satellite->collectTransparent(out);
        }
    }

    void setType(BodyType bodyType) { type = bodyType; }
    void setOrbitAngle(double angle) { orbitAngle = wrapAngle(angle); }
    void setRotationAngle(double angle) { rotationAngle = wrapAngle(angle); }
    double getRotationAngle() const { return rotationAngle; }
    void setData(const Astro::BodyData* bodyData) { data = bodyData; }
    const Astro::BodyData* getData() const { return data; }
    void setTiltChildren(bool tilt) { tiltChildren = tilt; }
    bool getTiltChildren() const { return tiltChildren; }
    float getAxialTilt() const { return axialTilt; }

    void setNavigable(bool value) { navigable = value; }
    bool isNavigable() const { return navigable; }

    float getBoundingRadius() const {
        float radius = scale;
        for (const CelestialBody* child : satellites) {
            if (child->orbitRadius == 0.0f) {
                radius = std::max(radius, child->scale);
            }
        }
        return radius;
    }

    const glm::dvec3& getExactPosition() const { return exactPosition; }
    glm::vec3 getWorldPosition() const { return worldPosition; }
    const glm::mat4& getModelMatrix() const { return modelMatrix; }
};
