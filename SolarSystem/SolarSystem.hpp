#pragma once
#include <algorithm>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <vector>
#include <memory>
#include <iostream>
#include <string>
#include "CelestialBody.hpp"
#include "Sphere.hpp"
#include "Quad.hpp"
#include "ShapeModel.hpp"
#include "AstronomicalData.hpp"
#include "Hud.hpp"
#include "OrbitRenderer.hpp"
#include "Ephemeris.hpp"
#include "Orbits.hpp"
#include "IauRotation.hpp"
#include "AsteroidBelt.hpp"
#include "StarField.hpp"
#include "SkyLabels.hpp"

class SolarSystem {
private:
    double simTimeSeconds = 0.0;
    // DECLARATION ORDER IS SIGNIFICANT: members are destroyed in reverse order,
    // so the geometries must come BEFORE the bodies pointing at them, otherwise
    // the Geometry* held by each CelestialBody would already be dangling while
    // the bodies are being destroyed. Textures are owned lazily by each body.
    Sphere sphereGeometry;
    Quad ringGeometry;
    // One mesh per irregular body: unlike the shared sphere, each measured shape
    // is unique. Declared before `bodies` so it outlives the nodes pointing at it.
    std::vector<std::unique_ptr<ShapeModel>> shapeModels;
    Astro::ScaleConverter converter;

    std::vector<std::unique_ptr<CelestialBody>> bodies;
    std::unique_ptr<CelestialBody> skySphere;

    CelestialBody* sun;
    CelestialBody* currentTarget;
    uint64_t frameCounter = 0;
    bool ephemerisApplied = false;

    // Non-owning list of the alpha-blended bodies, gathered once after the tree
    // is built and re-sorted per frame for the transparent pass.
    std::vector<CelestialBody*> transparentBodies;

    OrbitRenderer orbitRenderer;
    AsteroidBelt belt{"resources/asteroid_belt.bin"};
    StarField starField{"resources/stars.bin"};
    SkyLabels skyLabels{"resources/sky_labels.txt"};
    std::vector<CelestialBody*> comets;

    Ephemeris ephemeris{"resources/de440_1900_2200.bin"};

    // How each body is driven: a DE440 item and/or an IAU rotation model.
    struct BodyLink {
        CelestialBody* body;
        int deItem;                    // -1 = keeps its Kepler elements
        const Astro::IauBody* iau;     // nullptr = keeps tilt + spin
        glm::dmat3 meshToBody;
        const Astro::SatelliteOrbit* moon = nullptr;   // fitted planetary moon
        std::shared_ptr<MoonTable> moonTable;           // its JPL correction, or a small body's barycentric JPL position
    };
    std::vector<BodyLink> links;

    // A ring texture laid from innerKm to outerKm about the planet; dust (forward
    // scattering) inside dustBelowKm. Ring maps are tiny (~1.5 MB total), kept resident.
    void addRings(CelestialBody* planet, const std::string& name, const std::string& texture,
                  float innerKm, float outerKm, float dustBelowKm) {
        auto rings = std::make_unique<CelestialBody>(name, texture, &ringGeometry,
                                                     0.0f, 0.0f, 0.0f, 0.0f, outerKm);
        rings->setType(BodyType::Ring);
        rings->setRingProfile(innerKm / outerKm, dustBelowKm / outerKm);
        rings->setNavigable(false);
        rings->setPermanent(true);
        rings->ensureSurfaceTexture();
        planet->addSatellite(rings.get());
        bodies.push_back(std::move(rings));
    }

    void recenterOnTarget() {
        if (sun && currentTarget) {
            sun->applyOrigin(currentTarget->getExactPosition());
        }
    }

public:
    // 50 parallels, 100 meridians.
    SolarSystem() : sphereGeometry(1.0f, 50, 100), sun(nullptr), currentTarget(nullptr) {
        // Initialize simulation clock to real-time UTC
        const auto now = std::chrono::system_clock::now();
        simTimeSeconds = std::chrono::duration<double>(now.time_since_epoch()).count();

        buildSystem();
        currentTarget = sun;

        if (sun) {
            sun->collectTransparent(transparentBodies);
            setSimUnixSeconds(simTimeSeconds);
        }
    }

    // Holds geometries with OpenGL handles and a web of internal pointers:
    // copying or moving it would make no sense and would break the tree.
    SolarSystem(const SolarSystem&)            = delete;
    SolarSystem& operator=(const SolarSystem&) = delete;
    SolarSystem(SolarSystem&&)                 = delete;
    SolarSystem& operator=(SolarSystem&&)      = delete;

    void selectParent() {
        if (currentTarget && currentTarget->getParent() != nullptr) {
            currentTarget = currentTarget->getParent();
            recenterOnTarget();
        }
    }

    void selectFirstChild() {
        if (!currentTarget) return;

        for (CelestialBody* child : currentTarget->getSatellites()) {
            if (child->isNavigable()) {
                currentTarget = child;
                recenterOnTarget();
                return;
            }
        }
    }

    const CelestialBody* getTarget() const { return currentTarget; }
    const CelestialBody* findBody(const std::string& name) const {
        for (const auto& body : bodies) {
            if (body->isNavigable() && body->getName() == name) return body.get();
        }
        return nullptr;
    }

    // The body a typed name means, or nullptr: see bestNameMatch.
    const CelestialBody* findByPrefix(const std::string& typed) const {
        std::vector<const CelestialBody*> navigable;
        std::vector<std::string> names;
        for (const auto& body : bodies) {
            if (body->isNavigable()) { navigable.push_back(body.get()); names.push_back(body->getName()); }
        }
        const int i = bestNameMatch(names, typed);
        return (i < 0) ? nullptr : navigable[i];
    }

    // The first name that starts with what was typed, else the first that contains it,
    // case aside ("io" -> Io before Dione). -1 for none or "".
    static int bestNameMatch(const std::vector<std::string>& names, const std::string& typed) {
        if (typed.empty()) return -1;
        const auto lower = [](std::string s) { for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c))); return s; };
        const std::string key = lower(typed);
        int contains = -1;
        for (int i = 0; i < static_cast<int>(names.size()); ++i) {
            const std::string name = lower(names[i]);
            if (name.rfind(key, 0) == 0) return i;
            if (contains < 0 && name.find(key) != std::string::npos) contains = i;
        }
        return contains;
    }

    bool selectByName(const std::string& name) {
        for (const auto& body : bodies) {
            if (body->isNavigable() && body->getName() == name) {
                currentTarget = body.get();
                recenterOnTarget();
                return true;
            }
        }
        return false;
    }

    void selectNextSibling()     { moveToSibling(+1); }
    void selectPreviousSibling() { moveToSibling(-1); }

    glm::vec3 getSunPosition() const { return sun ? sun->getWorldPosition() : glm::vec3(0.0f); }

    glm::vec3 getTargetPosition() const {
        if (currentTarget) return currentTarget->getWorldPosition();
        return glm::vec3(0.0f);
    }

    std::string getTargetName() const {
        if (currentTarget) return currentTarget->getName();
        return "Sun";
    }

    const Astro::BodyData* getTargetData() const {
        return currentTarget ? currentTarget->getData() : nullptr;
    }

    // The HUD's orbit radius and period where they change (Orbits.hpp): a small body's
    // line, Halley 75.5 -> 72.6 years at its 2061 passage; Hyperion's and Nereid's turn on
    // the real path. periodDays 0 for the rest, whose mean values the HUD keeps.
    Astro::KeplerianBasis getTargetOrbit() const {
        for (const BodyLink& link : links) {
            if (link.body != currentTarget || link.moonTable == nullptr) continue;
            if (link.moon == nullptr) return currentTarget->getOrbitBasis();
            if (Orbits::offAnyEllipse(*link.moon)) return Orbits::measuredTurn(*link.moon, *link.moonTable, Astro::unixToJulianDateTdb(simTimeSeconds));
        }
        return Astro::KeplerianBasis{};
    }

    int getTargetSatelliteCount() const {
        if (!currentTarget) return 0;

        int count = 0;
        for (const CelestialBody* child : currentTarget->getSatellites()) {
            if (child->isNavigable()) ++count;
        }
        return count;
    }

    std::string getTargetPath() const {
        std::vector<std::string> chain;
        for (const CelestialBody* node = currentTarget; node != nullptr; node = node->getParent()) {
            chain.push_back(node->getName());
        }

        std::string path;
        for (auto it = chain.rbegin(); it != chain.rend(); ++it) {
            if (!path.empty()) path += "  >  ";
            path += *it;
        }
        return path;
    }

    float getTargetRadius() const {
        if (currentTarget) return currentTarget->getBoundingRadius();
        return 1.0f;
    }

    void syncRotationsToEpoch(double julianCenturies) {
        const double D = julianCenturies * Astro::DAYS_PER_JULIAN_CENTURY;
        for (auto& body : bodies) {
            const Astro::BodyData* d = body->getData();
            if (d != nullptr && d->rotationPeriodDays != 0.0) {
                const double period = (d->axialTiltDegrees > 90.0)
                    ? std::abs(d->rotationPeriodDays)
                    : d->rotationPeriodDays;
                const double angle = (D / period) * glm::two_pi<double>();
                body->setRotationAngle(angle);
            }
        }
    }

    void update(float deltaTime) {
        setSimUnixSeconds(simTimeSeconds + static_cast<double>(deltaTime));
    }

    void updateSkyPosition(const glm::vec3& cameraPosition) {
        if (!skySphere) return;

        static const glm::mat4 skyOrientation =
            glm::mat4(Astro::galacticToWorld() * Astro::skyTextureToGalactic());

        skySphere->update(0.0, 0.0f, glm::dmat4(glm::translate(glm::mat4(1.0f), cameraPosition) * skyOrientation));
    }

    double getSimUnixSeconds() const { return simTimeSeconds; }
    void setSimUnixSeconds(double s) {
        const double clamped = std::clamp(s, firstUnixSeconds, lastUnixSeconds);
        if (ephemerisApplied && clamped == simTimeSeconds) return;
        simTimeSeconds = clamped;
        ephemerisApplied = true;
        const double T = Astro::unixToJulianCenturies(simTimeSeconds);
        syncRotationsToEpoch(T);
        applyEphemeris();
        if (sun) {
            sun->update(T, 0.0f, glm::dmat4(1.0));
            recenterOnTarget();
        }
    }

    // The bundled ephemeris span, as the clock limits.
    static constexpr double firstUnixSeconds = -2208988800.0;  // 1900-01-01 00:00 UTC
    static constexpr double lastUnixSeconds  = 7289654399.0;   // 2200-12-31 23:59:59 UTC
    double getJulianDate() const { return Astro::unixToJulianDate(simTimeSeconds); }
    double getJulianCenturies() const { return Astro::unixToJulianCenturies(simTimeSeconds); }

    // Lazy texture streaming thresholds (angular radius = scale / distance):
    // load once the disc reaches ~2 px radius at 1080p, keep until half that size
    // so bodies hovering on the boundary never thrash between load and eviction.
    static constexpr float textureLoadRadius = 0.001f;
    static constexpr float textureKeepRadius = 0.0005f;

    struct TextureStreamEntry {
        bool permanent;
        bool resident;
        bool active;
        uint64_t lastUsedFrame;
    };

    // Pure LRU victim selection: picks the least-recently-used evictable body,
    // or -1 if within budget or every resident body is permanent / currently active.
    static int pickEvictionVictim(const std::vector<TextureStreamEntry>& entries,
                                  size_t totalBytes, size_t budgetBytes) {
        if (totalBytes <= budgetBytes) return -1;
        int victim = -1;
        for (int i = 0; i < static_cast<int>(entries.size()); ++i) {
            const TextureStreamEntry& e = entries[i];
            if (e.permanent || !e.resident || e.active) continue;
            if (victim < 0 || e.lastUsedFrame < entries[victim].lastUsedFrame) victim = i;
        }
        return victim;
    }

    static bool isBodyActiveForStreaming(float angularRadius, bool isTarget) {
        return isTarget || angularRadius > textureKeepRadius;
    }

    static bool shouldLoadBodyTexture(float angularRadius, bool isTarget) {
        return isTarget || angularRadius > textureLoadRadius;
    }

    void draw(const UniformLocations& locs, const glm::vec3& cameraPosition) {
        updateTextureStreaming(cameraPosition);

        // Keep the light anchored to the Sun in target-centered render space.
        const glm::vec3 sunPos = sun ? sun->getWorldPosition() : glm::vec3(0.0f);
        const float sunRadius = sun ? sun->getScale() : 0.0f;
        if (sun) {
            glUniform3fv(locs.lightPos, 1, &sunPos[0]);
            glUniform1f(locs.sunRadius, sunRadius);
        }

        // Background star sphere first, at infinity, without writing depth so
        // every solar-system body and beacon renders cleanly in front of it.
        // Added onto the stars drawn before it (drawStars), not over them.
        if (skySphere) {
            glDepthMask(GL_FALSE);
            glBlendFunc(GL_ONE, GL_ONE);
            skySphere->drawSelf(locs);
            glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
            glDepthMask(GL_TRUE);
        }

        // Opaque 3D meshes.
        if (sun) sun->drawOpaque(locs, cameraPosition, sunPos, sunRadius, currentTarget);

        // True-scale solar corona around the Sun's 3D photosphere.
        drawSunGlow(locs, cameraPosition);
        for (const CelestialBody* comet : comets) drawCometTail(locs, cameraPosition, comet);

        if (transparentBodies.empty()) return;

        const auto distanceSquared = [&cameraPosition](const CelestialBody* body) {
            const glm::vec3 offset = body->getWorldPosition() - cameraPosition;
            return glm::dot(offset, offset);
        };

        std::sort(transparentBodies.begin(), transparentBodies.end(),
                  [&distanceSquared](const CelestialBody* a, const CelestialBody* b) {
                      return distanceSquared(a) > distanceSquared(b);
                  });

        glDepthMask(GL_FALSE);
        for (const CelestialBody* body : transparentBodies) {
            body->drawSelf(locs);
        }
        glDepthMask(GL_TRUE);
    }

    // Before draw(): the catalogue stars, then draw() adds the Milky Way picture.
    void drawStars(const glm::mat4& view, const glm::mat4& projection) const {
        static const glm::mat3 icrfToWorld(Astro::icrfToWorld());
        const double years = (Astro::unixToJulianDateTdb(simTimeSeconds) - 2451545.0) / 365.25;
        starField.draw(view, projection, icrfToWorld, static_cast<float>(years));
        skyLabels.drawLines(view, projection, icrfToWorld);
    }

    void toggleStarNames() { skyLabels.showStarNames = !skyLabels.showStarNames; }
    void toggleConstellations() { skyLabels.showConstellations = !skyLabels.showConstellations; }

    // Names on the sky, hidden behind the focused body as collectMarkers hides the others.
    void collectSkyLabels(const glm::mat4& view, const glm::mat4& projection, const glm::vec3& cameraPosition,
                          unsigned int width, unsigned int height, std::vector<BodyMarker>& out) const {
        static const glm::mat3 icrfToWorld(Astro::icrfToWorld());
        const float targetR = currentTarget ? currentTarget->getScale() : 0.0f;
        const auto hidden = [&](const glm::vec3& dir) {
            const float t = glm::dot(-cameraPosition, dir);
            return t > 0.0f && glm::dot(cameraPosition, cameraPosition) - t * t < targetR * targetR;
        };
        skyLabels.collect(view, projection, icrfToWorld, width, height, hidden, out);
    }

    void drawBelt(const glm::mat4& view, const glm::mat4& projection, const glm::vec3& cameraPosition) const {
        // Ecliptic J2000 to world: the same axes as Astro::icrfToWorld() before its obliquity turn.
        static const glm::mat3 eclipticToWorld(1, 0, 0, 0, 0, -1, 0, 1, 0);
        // A picture of the belt from outside it: seen from within, 58,000 dots would fill
        // a sky where no asteroid is visible to the eye. Fades in from 3.3 to 6.7 AU.
        const float fromSun = glm::length(cameraPosition - getSunPosition());
        const float alpha = orbitRenderer.showsMinorBodies() ? std::clamp((fromSun - 5.0e8f) / 5.0e8f, 0.0f, 1.0f) : 0.0f;
        if (alpha > 0.0f) belt.draw(view, projection, getSunPosition(), Astro::unixToJulianDateTdb(simTimeSeconds), eclipticToWorld, alpha);
    }

    void toggleOrbitLines() { orbitRenderer.toggle(); }
    void setOrbitMode(OrbitRenderer::Mode mode) { orbitRenderer.setMode(mode); }
    bool areOrbitLinesVisible() const { return orbitRenderer.isVisible(); }

    void drawOrbits(const glm::mat4& view, const glm::mat4& projection, const glm::vec3& cameraPosition) {
        orbitRenderer.render(bodies, sun, currentTarget, view, projection, glm::length(cameraPosition));
    }

    // Projects distant bodies onto 2D screen space so the HUD can draw a
    // luminous dot (sized by radius and distance) and the body's name beside it.
    void collectMarkers(const glm::mat4& viewProj, const glm::vec3& cameraPosition,
                        unsigned int width, unsigned int height,
                        std::vector<BodyMarker>& out) const {
        out.clear();
        const float targetR = currentTarget ? currentTarget->getScale() : 0.0f;

        for (const auto& bodyPtr : bodies) {
            const CelestialBody* b = bodyPtr.get();
            if (!b->isNavigable() || b == currentTarget) continue;

            const glm::vec3 pos = b->getWorldPosition();
            const glm::vec3 toBody = pos - cameraPosition;
            const float dist = glm::length(toBody);
            if (dist <= 0.0f) continue;

            const float angularRadius = b->getScale() / dist;
            // Skip once the 3D body is large on screen.
            if (angularRadius > 0.035f) continue;

            // Show a moon's marker only when inspecting its parent system or
            // when its orbit is wide enough on screen to separate from the planet.
            const CelestialBody* parent = b->getParent();
            if (parent != nullptr && parent != sun) {
                const bool inSameSystem = (parent == currentTarget ||
                                           (currentTarget && currentTarget->getParent() == parent));
                if (!inSameSystem && (b->getOrbitRadius() / dist < 0.012f)) continue;
            }

            // Occlusion check against the currently focused body at (0,0,0).
            if (targetR > 0.0f) {
                const glm::vec3 dir = toBody / dist;
                const float t = glm::dot(-cameraPosition, dir);
                if (t > 0.0f && t < dist) {
                    const float perpSq = glm::dot(cameraPosition, cameraPosition) - t * t;
                    if (perpSq < targetR * targetR) continue;
                }
            }

            const glm::vec4 clip = viewProj * glm::vec4(pos, 1.0f);
            if (clip.w <= 0.0f) continue;

            const glm::vec3 ndc = glm::vec3(clip) / clip.w;
            if (ndc.x < -1.0f || ndc.x > 1.0f || ndc.y < -1.0f || ndc.y > 1.0f) continue;

            const float sx = (ndc.x * 0.5f + 0.5f) * static_cast<float>(width);
            const float sy = (1.0f - (ndc.y * 0.5f + 0.5f)) * static_cast<float>(height);

            // Illuminated fraction facing the camera (1 = full phase, 0 = new/backlit).
            float phase = 1.0f;
            if (b != sun && sun != nullptr) {
                const glm::vec3 toSun = sun->getWorldPosition() - pos;
                const float sunDist = glm::length(toSun);
                if (sunDist > 0.0f) {
                    phase = 0.5f * (1.0f + glm::dot(toSun / sunDist, -toBody / dist));
                }
            }

            // Apparent magnitude from radius / distance and illuminated phase.
            const float logAng = std::log10(std::max(angularRadius, 1.0e-9f));
            float prominence = std::clamp((logAng + 8.5f) / 5.5f, 0.20f, 1.0f);
            if (b == sun) prominence = 1.0f;

            // Fade the synthetic point out as soon as the real 3D sphere is
            // resolved (> ~2.5 px radius, such as the Moon seen from Earth), so
            // the 3D sphere and its true crescent/new phase are never covered.
            const float pointFade = std::clamp((0.0018f - angularRadius) / (0.0018f - 0.0008f), 0.0f, 1.0f);
            const float phaseFactor = (b == sun) ? 1.0f : std::pow( std::clamp(phase, 0.0f, 1.0f), 0.75f);

            BodyMarker m;
            m.name       = b->getName();
            m.x          = sx;
            m.y          = sy;
            m.prominence = prominence * (0.25f + 0.75f * phaseFactor);
            m.dotAlpha   = (0.25f + 0.75f * prominence) * phaseFactor * pointFade;
            m.labelAlpha = (0.35f + 0.55f * prominence) * (0.25f + 0.75f * phaseFactor);
            // Minor bodies keep their clickable dot; their names only with O's second press.
            if (!orbitRenderer.showsMinorBodies() && Orbits::isMinorBody(b->getName(), parent == sun)) m.labelAlpha = 0.0f;
            // Offset label outside the resolved 3D disc when pointFade == 0.
            const float screenDiscRadius = angularRadius * static_cast<float>(height) * 1.2f;
            const float dotRadius = ((b == sun) ? 7.0f : (2.0f + 3.8f * prominence)) * (0.4f + 0.6f * phaseFactor);
            m.radius     = (pointFade > 0.01f) ? dotRadius : std::max(4.0f, screenDiscRadius);
            m.color      = (b == sun) ? glm::vec3(1.0f, 0.92f, 0.65f) : b->getTint();
            out.push_back(std::move(m));
        }

        std::sort(out.begin(), out.end(), [](const BodyMarker& a, const BodyMarker& b) {
            return a.prominence > b.prominence;
        });
    }

private:
    // True-scale solar corona around the Sun (no artificial angular inflation).
    void drawSunGlow(const UniformLocations& locs, const glm::vec3& cameraPosition) {
        if (!sun) return;

        const glm::vec3 sunPos = sun->getWorldPosition();
        const float dist = glm::length(sunPos - cameraPosition);
        const float sunRadius = sun->getScale();
        if (dist <= sunRadius) return;

        const float glowRadius = sunRadius * 1.45f;
        const glm::mat4 glowModel = glm::translate(glm::mat4(1.0f), sunPos)
                                  * glm::scale(glm::mat4(1.0f), glm::vec3(glowRadius));
        const glm::mat3 identityNormal(1.0f);

        glDepthMask(GL_FALSE);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE);
        glUniformMatrix4fv(locs.model, 1, GL_FALSE, &glowModel[0][0]);
        glUniformMatrix3fv(locs.normalMatrix, 1, GL_FALSE, &identityNormal[0][0]);
        glUniform1i(locs.bodyType, static_cast<int>(BodyType::SunGlow));
        glUniform1f(locs.parentRadius, 0.0f);
        sphereGeometry.draw();
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        glDepthMask(GL_TRUE);
    }

    // A comet's coma and tails: quads from the nucleus away from the Sun, turned to face
    // the camera. Sizes follow the 1986 apparition: the gas starts to stream near 3 AU,
    // the tail reaches ~10 million km at 1 AU and grows as the inverse square of the
    // distance. shortcut: every comet gets Halley's activity and sizes; Hale-Bopp's
    // were ~10 times larger and began at 7 AU, scale by nucleus if that matters.
    void drawCometTail(const UniformLocations& locs, const glm::vec3& cameraPosition, const CelestialBody* comet) {
        if (!sun) return;
        const glm::vec3 head = comet->getWorldPosition();
        const glm::vec3 fromSun = head - sun->getWorldPosition();
        const float rAu = glm::length(fromSun) / 1.495978707e8f;
        const float activity = std::clamp((3.0f - rAu) / 1.5f, 0.0f, 1.0f);
        if (activity <= 0.0f) return;

        const float length = std::min(1.0e7f / (rAu * rAu), 3.0e7f);
        const float coma = 0.012f * length;                      // ~1e5 km at 1 AU
        const glm::vec3 axis = fromSun / glm::length(fromSun);
        const float halfLength = 0.5f * (length + coma);
        const float halfWidth = 0.16f * length;
        // Where the comet came from, across the anti-Sun axis: the dust lags that way.
        const Astro::KeplerianBasis& orbit = comet->getOrbitBasis();
        const glm::vec3 velocity(glm::normalize(-std::sin(orbit.E_rad) * orbit.P_world
                                                + std::sqrt(1.0 - orbit.e * orbit.e) * std::cos(orbit.E_rad) * orbit.Q_world));
        const glm::vec3 behind = -velocity - axis * glm::dot(-velocity, axis);
        const glm::mat3 identityNormal(1.0f);

        glDepthMask(GL_FALSE);
        glDisable(GL_CULL_FACE);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE);
        glUniformMatrix3fv(locs.normalMatrix, 1, GL_FALSE, &identityNormal[0][0]);
        glUniform1i(locs.bodyType, static_cast<int>(BodyType::CometTail));
        glUniform1f(locs.parentRadius, coma / (length + coma));   // where the nucleus sits along the quad
        glUniform1f(locs.airless, activity);
        for (int dust = 1; dust >= 0; --dust) {
            // The dust tail leans ~25 deg off the anti-Sun line towards the orbit behind.
            const glm::vec3 dir = dust ? glm::normalize(axis + 0.45f * behind) : axis;
            glm::vec3 side = glm::cross(dir, cameraPosition - head);
            if (glm::dot(side, side) < 1e-12f) side = glm::cross(dir, glm::vec3(0.0f, 1.0f, 0.0f));
            side = glm::normalize(side);
            // Quad x runs from the coma's back edge (-1) to the tail's end (+1), z across.
            glm::mat4 model(1.0f);
            model[0] = glm::vec4(dir * halfLength, 0.0f);
            model[1] = glm::vec4(glm::cross(side, dir), 0.0f);
            model[2] = glm::vec4(side * halfWidth, 0.0f);
            model[3] = glm::vec4(head + dir * (halfLength - coma), 1.0f);
            glUniformMatrix4fv(locs.model, 1, GL_FALSE, &model[0][0]);
            // The bend, seen on screen: how much of "behind" lies along the quad's width.
            glUniform2f(locs.cometTail, float(dust), dust ? 0.6f * glm::dot(glm::normalize(behind + 1e-9f), side) : 0.0f);
            ringGeometry.draw();
        }
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        glEnable(GL_CULL_FACE);
        glDepthMask(GL_TRUE);
    }

    void linkBody(CelestialBody* body, const Astro::BodyData& data, bool shapeModel) {
        static const std::pair<const Astro::BodyData*, Ephemeris::Item> deBodies[] = {
            {&Astro::Mercury, Ephemeris::Mercury}, {&Astro::Venus, Ephemeris::Venus},
            {&Astro::Earth, Ephemeris::EarthMoonBarycentre}, {&Astro::Moon, Ephemeris::MoonGeocentric},
            {&Astro::Mars, Ephemeris::Mars}, {&Astro::Jupiter, Ephemeris::Jupiter},
            {&Astro::Saturn, Ephemeris::Saturn}, {&Astro::Uranus, Ephemeris::Uranus},
            {&Astro::Neptune, Ephemeris::Neptune}, {&Astro::Pluto, Ephemeris::Pluto}};

        BodyLink link{body, -1, nullptr, shapeModel ? Astro::shapeModelMeshToBody() : Astro::sphereMeshToBody(), nullptr, nullptr};
        for (const auto& [d, item] : deBodies) {
            if (d == &data) link.deItem = item;
        }
        for (const Astro::BodyData* d : {&Astro::Ceres, &Astro::Pallas, &Astro::Vesta, &Astro::Ida, &Astro::Eros,
                                         &Astro::Gaspra, &Astro::Haumea, &Astro::Eris, &Astro::Makemake, &Astro::Halley,
                                         &Astro::Encke, &Astro::Tempel1, &Astro::ChuryumovGerasimenko, &Astro::Hartley2,
                                         &Astro::HaleBopp, &Astro::Quaoar, &Astro::Orcus, &Astro::Gonggong, &Astro::Sedna,
                                         &Astro::Arrokoth}) {
            if (d == &data) link.moonTable = std::make_shared<MoonTable>(std::string("resources/bodies/") + data.name + ".bin");
        }
        for (const Astro::IauBody& iau : Astro::iauBodies()) {
            if (std::string(iau.name) == data.name) link.iau = &iau;
        }
        for (const Astro::SatelliteOrbit& orbit : Astro::satelliteOrbits()) {
            if (std::string(orbit.name) == data.name) {
                link.moon = &orbit;
                link.moonTable = std::make_shared<MoonTable>(std::string("resources/moons/") + data.name + ".bin");
            }
        }
        if (link.iau != nullptr && link.iau->radii[0] > 0.0 && !shapeModel) {
            const double* r = link.iau->radii;   // body x, y, z -> mesh x, z, y
            body->setRadii(glm::vec3(glm::dvec3(r[0], r[2], r[1])));
        }
        links.push_back(link);
    }

    // DE440's Pluto is the Pluto-Charon barycentre, 2,100 km from Pluto: Charon (PLU060
    // GM 106.10 km^3/s^2) pulls it that way. Nix, Hydra and the rest add under 1 km.
    glm::dvec3 plutoCentreOffset(int item, double jdTdb) const {
        if (item != Ephemeris::Pluto) return glm::dvec3(0.0);
        for (const BodyLink& m : links) {
            if (m.moon == nullptr || std::string(m.moon->name) != "Charon") continue;
            return Orbits::plutoBarycentreOffset(Orbits::moonPosition(*m.moon, *m.moonTable, jdTdb), ephemeris);
        }
        return glm::dvec3(0.0);
    }

    // Positions from DE440 and orientations from the IAU models at the current clock.
    void applyEphemeris() {
        const double jdUt  = Astro::unixToJulianDateUt1(simTimeSeconds);
        const double jdTdb = Astro::unixToJulianDateTdb(simTimeSeconds);
        const double T = (jdTdb - Astro::J2000_EPOCH_JD) / Astro::DAYS_PER_JULIAN_CENTURY;
        const glm::dmat3 toWorld = Astro::icrfToWorld();
        const Ephemeris::State sunBary = ephemeris.evaluate(Ephemeris::Sun, jdTdb);
        double totalSolarSystemMu = 0.0;
        for (int i = 0; i < 10; ++i) totalSolarSystemMu += ephemeris.gravitationalParameter(i);

        for (const BodyLink& link : links) {
            if (link.deItem == Ephemeris::MoonGeocentric) {
                const Ephemeris::State m = ephemeris.moonForShadows(jdTdb);
                link.body->setEphemerisOffset(toWorld * m.position,
                    Astro::osculatingBasis(toWorld * m.position, toWorld * m.velocity / Astro::SECONDS_PER_DAY,
                                           ephemeris.gravitationalParameter(3)));
            } else if (link.moon != nullptr) {
                // shortcut: DE440 places each giant at its system barycentre, under 300 km
                // from its centre (Pluto, 2,100 km off, is moved to its centre below).
                link.body->setEphemerisOffset(toWorld * Orbits::moonPosition(*link.moon, *link.moonTable, jdTdb),
                    Orbits::rotated(Orbits::moonLine(*link.moon, *link.moonTable, jdTdb), toWorld));
            } else if (link.moonTable != nullptr) {
                // Asteroids, dwarf planets, comets: barycentric JPL table minus the DE440 Sun.
                glm::dvec3 fromSun;
                const Astro::KeplerianBasis b = Orbits::smallBodyLine(ephemeris, *link.moonTable, jdTdb, &fromSun);
                link.body->setEphemerisOffset(toWorld * fromSun, Orbits::rotated(b, toWorld));
            } else if (link.deItem >= 0) {
                const auto item = static_cast<Ephemeris::Item>(link.deItem);
                if (item >= Ephemeris::Saturn) {
                    // The Sun swings round the barycentre under Jupiter's pull, so heliocentric
                    // ellipses of the slow outer planets wobble; draw them about the barycentre.
                    const Ephemeris::State bary = ephemeris.evaluate(item, jdTdb);
                    const glm::dvec3 helioPos = bary.position - sunBary.position;
                    Astro::KeplerianBasis b = Astro::osculatingBasis(toWorld * bary.position,
                                                                     toWorld * bary.velocity / Astro::SECONDS_PER_DAY,
                                                                     totalSolarSystemMu);
                    b.focus_world = toWorld * (-sunBary.position);   // the barycentre, from the Sun
                    link.body->setEphemerisOffset(toWorld * (helioPos - plutoCentreOffset(item, jdTdb)), b);
                } else {
                    Ephemeris::State p;
                    if (item == Ephemeris::EarthMoonBarycentre) {
                        p = ephemeris.earthForShadows(jdTdb);
                    } else {
                        const Ephemeris::State bary = ephemeris.evaluate(item, jdTdb);
                        p = {bary.position - sunBary.position, bary.velocity - sunBary.velocity};
                    }
                    const double mu = ephemeris.gravitationalParameter(0) + ephemeris.gravitationalParameter(link.deItem + 1);
                    link.body->setEphemerisOffset(toWorld * p.position,
                        Astro::osculatingBasis(toWorld * p.position, toWorld * p.velocity / Astro::SECONDS_PER_DAY, mu));
                }
            }

            if (link.body->getData() == &Astro::Earth) {
                const glm::dvec3 nut = ephemeris.evaluate(Ephemeris::Nutation, jdTdb).position;
                link.body->setPole(toWorld * Astro::earthToIcrf(jdUt, jdTdb, nut.x, nut.y) * link.meshToBody,
                                   toWorld * Astro::earthToIcrf(jdUt, jdTdb, nut.x, nut.y, false) * link.meshToBody);
            } else if (link.body->getData() == &Astro::Moon) {
                const glm::dmat3 frame = toWorld * Astro::moonToIcrf(ephemeris.evaluate(Ephemeris::Librations, jdTdb).position) * link.meshToBody;
                link.body->setPole(frame, frame);
            } else if (link.iau != nullptr) {
                const Astro::IauBody& b = *link.iau;
                double ra = b.ra[0] + T * (b.ra[1] + T * b.ra[2]);
                double dec = b.dec[0] + T * (b.dec[1] + T * b.dec[2]);
                const double d = jdTdb - Astro::J2000_EPOCH_JD;
                double w = b.pm[0] + d * (b.pm[1] + d * b.pm[2]);
                for (const Astro::IauTerm& term : b.terms) {
                    const double arg = glm::radians(term.a0 + T * (term.a1 + T * term.a2));
                    ra += term.ra * std::sin(arg);
                    dec += term.dec * std::cos(arg);
                    w += term.pm * std::sin(arg);
                }
                ra = glm::radians(ra); dec = glm::radians(dec);
                w = glm::radians(std::fmod(w, 360.0));
                link.body->setPole(toWorld * Astro::poleToIcrf(ra, dec, w) * link.meshToBody,
                                   toWorld * Astro::poleToIcrf(ra, dec, 0.0) * link.meshToBody);
            }
        }
    }

    // Representative orbit/beacon tints sampled from the bundled maps, so distant
    // bodies keep their colours before their textures are loaded and after eviction.
    static glm::vec3 defaultTint(const std::string& name) {
        static const std::pair<const char*, glm::vec3> table[] = {
            {"Venus",                 {1.00f, 0.87f, 0.67f}},
            {"Earth",                 {0.90f, 0.94f, 1.00f}},
            {"Mars",                  {1.00f, 0.64f, 0.53f}},
            {"Jupiter",               {1.00f, 0.94f, 0.87f}},
            {"Saturn",                {1.00f, 0.95f, 0.85f}},
            {"Uranus",                {0.81f, 0.98f, 1.00f}},
            {"Neptune",               {0.49f, 0.60f, 1.00f}},
            {"Pluto",                 {1.00f, 0.97f, 0.91f}},
            {"Io",                    {1.00f, 0.94f, 0.80f}},
            {"Europa",                {1.00f, 0.98f, 0.92f}},
            {"Amalthea",              {1.00f, 0.70f, 0.60f}},
            {"Metis",                 {1.00f, 0.92f, 0.84f}},
            {"Thebe",                 {1.00f, 0.90f, 0.83f}},
            {"Adrastea",              {1.00f, 0.94f, 0.88f}},
            {"Hyperion",              {1.00f, 0.89f, 0.79f}},
            {"Titania",               {1.00f, 0.89f, 0.83f}},
            {"Makemake",              {1.00f, 0.79f, 0.73f}},
            {"Quaoar",                {1.00f, 0.80f, 0.70f}},
            {"Gonggong",              {1.00f, 0.75f, 0.65f}},
            {"Sedna",                 {1.00f, 0.67f, 0.56f}},
            {"Arrokoth",              {1.00f, 0.73f, 0.63f}},
            {"Eris",                  {0.95f, 0.97f, 1.00f}},
            {"Halley",                {1.00f, 0.94f, 0.89f}},
            {"Encke",                 {1.00f, 0.94f, 0.89f}},
            {"Tempel 1",              {1.00f, 0.94f, 0.89f}},
            {"Churyumov-Gerasimenko", {1.00f, 0.94f, 0.89f}},
            {"Hartley 2",             {1.00f, 0.94f, 0.89f}},
            {"Hale-Bopp",             {1.00f, 0.94f, 0.89f}},
        };
        for (const auto& [bodyName, color] : table) {
            if (name == bodyName) return color;
        }
        return glm::vec3(0.99f, 0.99f, 0.97f);
    }

    float bodyAngularRadius(const CelestialBody* b, const glm::vec3& cameraPosition) const {
        const float dist = glm::length(b->getWorldPosition() - cameraPosition);
        return (dist > 0.0f) ? (b->getScale() / dist) : 1.0f;
    }

    void evictTexturesToBudget(const glm::vec3& cameraPosition) {
        while (Texture::totalVramBytes > Texture::vramBudget) {
            std::vector<TextureStreamEntry> entries;
            entries.reserve(bodies.size());
            for (const auto& b : bodies) {
                const bool active = isBodyActiveForStreaming(bodyAngularRadius(b.get(), cameraPosition),
                                                             b.get() == currentTarget);
                entries.push_back({b->isPermanent(), b->hasResidentTextures(), active, b->getLastUsedFrame()});
            }
            const int victim = pickEvictionVictim(entries, Texture::totalVramBytes, Texture::vramBudget);
            if (victim < 0) break;   // every resident map is permanent or visible right now
            bodies[victim]->evictTextures();
        }
    }

    // Loads maps on demand when a body approaches (or is targeted) and evicts
    // least-recently-used maps after each upload so VRAM stays bounded.
    void updateTextureStreaming(const glm::vec3& cameraPosition) {
        ++frameCounter;

        for (auto& b : bodies) {
            const float ang = bodyAngularRadius(b.get(), cameraPosition);
            if (isBodyActiveForStreaming(ang, b.get() == currentTarget)) {
                b->markUsed(frameCounter);
            }
        }

        for (auto& b : bodies) {
            const float ang = bodyAngularRadius(b.get(), cameraPosition);
            if (!shouldLoadBodyTexture(ang, b.get() == currentTarget)) continue;
            // Evict after each single map upload so multi-map bodies (Earth 3x8K)
            // never stack all three maps above budget at once.
            if (b->ensureSurfaceTexture()) evictTexturesToBudget(cameraPosition);
            if (b->ensureCloudsTexture())  evictTexturesToBudget(cameraPosition);
            if (b->ensureNightTexture())   evictTexturesToBudget(cameraPosition);
            b->markUsed(frameCounter);
        }

        evictTexturesToBudget(cameraPosition);
    }

    Geometry* loadShape(const std::string& path, float textureLongitudeOffsetDegrees = 180.0f) {
        try {
            auto model = std::make_unique<ShapeModel>(path, textureLongitudeOffsetDegrees);
            std::cout << "[shape] " << path << ": " << model->getVertexCount()
                      << " vertices, " << model->getFaceCount() << " facets" << std::endl;
            Geometry* raw = model.get();
            shapeModels.push_back(std::move(model));
            return raw;
        } catch (const std::exception& e) {
            std::cerr << "[shape] " << e.what() << " - falling back to a sphere" << std::endl;
            return &sphereGeometry;
        }
    }

    CelestialBody* createBody(const Astro::BodyData& data, CelestialBody* parent,
                              Geometry* geometry = nullptr) {
        const float orbitRadius   = converter.getOrbitRadius(data);
        const float scale         = converter.getScale(data);
        const float orbitalSpeed  = converter.getOrbitalSpeed(data);
        const float rotationSpeed = converter.getRotationSpeed(data);
        const float axialTilt     = converter.getAxialTilt(data);

        auto body = std::make_unique<CelestialBody>(data.name,
                                                    std::string("resources/") + data.name + ".jpg",
                                                    geometry ? geometry : &sphereGeometry,
                                                    orbitRadius, orbitalSpeed, rotationSpeed,
                                                    axialTilt, scale);
        CelestialBody* raw = body.get();
        raw->setTint(defaultTint(data.name));

        if (parent != nullptr) {
            parent->addSatellite(raw);
        } else if (sun == nullptr) {
            sun = raw;
        }

        raw->setData(&data);
        // Only these have an atmosphere that shapes how their disc is lit.
        static const std::string withAir[] = {"Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Titan"};
        raw->setAirless(std::find(std::begin(withAir), std::end(withAir), data.name) == std::end(withAir));
        raw->setOrbitAngle(static_cast<double>(bodies.size()) * 2.39996322972865332);
        linkBody(raw, data, geometry != nullptr && geometry != &sphereGeometry);
        bodies.push_back(std::move(body));
        return raw;
    }

    void buildSystem() {
        // --- THE CENTRE ---
        sun = createBody(Astro::Sun, nullptr);
        sun->setType(BodyType::Sun);
        sun->setTiltChildren(false); // planetary orbits lie in the ecliptic, not the Sun's equator
        sun->setPermanent(true);
        sun->ensureSurfaceTexture();

        // --- BACKGROUND STAR SPHERE ---
        skySphere = std::make_unique<CelestialBody>("Stars", "resources/Stars.jpg",
                                                    &sphereGeometry, 0.0f, 0.0f, 0.0f, 0.0f, 2.5e10f);
        skySphere->setType(BodyType::Sky);
        skySphere->setPermanent(true);
        skySphere->ensureSurfaceTexture();

        // --- INNER PLANETS AND ASTEROID ---
        createBody(Astro::Mercury, sun);
        // Limb haze, colour x strength: Venus's thick sulphuric haze, Mars's thin dusty air.
        createBody(Astro::Venus, sun)->setAtmosphere(glm::vec3(1.0f, 0.90f, 0.65f) * 0.55f);

        CelestialBody* earth = createBody(Astro::Earth, sun);
        earth->setTiltChildren(false); // the Moon follows the ecliptic, not Earth's equator
        earth->setClouds("resources/EarthClouds.jpg");
        earth->setNight("resources/EarthNight.jpg");
        earth->setAtmosphere(glm::vec3(0.30f, 0.55f, 1.0f) * 0.45f);
        // Shadow edges: sunlight grazing the limb fades out over this much air, as a
        // fraction of the radius. Earth: 0 to 150 km, whose mean 75 km is Danjon's 1/85
        // widening of the umbra. shortcut: the others are estimates of their haze tops
        // (giants ~400 km over 1 bar, Titan's haze ~300 km), refine from occultation profiles.
        earth->setLimbSoftness(2.0f / 85.0f);
        createBody(Astro::Moon, earth);

        createBody(Astro::Eros, sun, loadShape("resources/models/Eros.obj"));

        CelestialBody* mars = createBody(Astro::Mars, sun);
        mars->setAtmosphere(glm::vec3(0.95f, 0.62f, 0.42f) * 0.18f);
        createBody(Astro::Phobos, mars, loadShape("resources/models/Phobos.tab"));
        createBody(Astro::Deimos, mars, loadShape("resources/models/Deimos.tab"));

        // --- ASTEROIDS & DWARF PLANET CERES ---
        createBody(Astro::Gaspra, sun, loadShape("resources/models/Gaspra.tab"));
        createBody(Astro::Vesta, sun, loadShape("resources/models/Vesta.tab"));
        createBody(Astro::Ceres, sun);
        createBody(Astro::Pallas, sun, loadShape("resources/models/Pallas.obj"));
        createBody(Astro::Ida, sun, loadShape("resources/models/Ida.tab"));

        // --- GAS GIANTS ---
        CelestialBody* jupiter = createBody(Astro::Jupiter, sun);
        CelestialBody* saturn  = createBody(Astro::Saturn, sun);
        CelestialBody* uranus  = createBody(Astro::Uranus, sun);
        CelestialBody* neptune = createBody(Astro::Neptune, sun);
        jupiter->setLimbSoftness(0.006f);
        saturn->setLimbSoftness(0.007f);
        uranus->setLimbSoftness(0.016f);
        neptune->setLimbSoftness(0.016f);

        // --- MOONS OF JUPITER ---
        createBody(Astro::Metis, jupiter);
        createBody(Astro::Adrastea, jupiter);
        createBody(Astro::Amalthea, jupiter);
        createBody(Astro::Thebe, jupiter);
        createBody(Astro::Io, jupiter);
        createBody(Astro::Europa, jupiter);
        createBody(Astro::Ganymede, jupiter);
        createBody(Astro::Callisto, jupiter);

        // --- MOONS OF SATURN ---
        createBody(Astro::Pan, saturn);
        createBody(Astro::Atlas, saturn);
        createBody(Astro::Prometheus, saturn);
        createBody(Astro::Pandora, saturn);
        createBody(Astro::Epimetheus, saturn);
        createBody(Astro::Janus, saturn);
        createBody(Astro::Mimas, saturn);
        createBody(Astro::Enceladus, saturn);
        createBody(Astro::Tethys, saturn);
        createBody(Astro::Dione, saturn);
        createBody(Astro::Rhea, saturn);
        createBody(Astro::Titan, saturn)->setLimbSoftness(0.12f);
        createBody(Astro::Iapetus, saturn);
        createBody(Astro::Hyperion, saturn)->setRadii(glm::vec3(180.1f, 102.7f, 133.0f));   // pck00011, mesh x, z, y

        // --- SATURN'S RINGS ---
        // D ring (dust) to F ring, 66,000-140,920 km, measured on the Cassini division
        // and the Encke gap; dust inside the C ring at 74,490 km: tools/ring_opacity.py.
        addRings(saturn, "Saturn's Rings", "resources/SaturnRings.png", 66000.0f, 140920.0f, 74490.0f);
        // Zeta (dust) to epsilon, 37,850-51,250 km: tools/uranus_rings.py.
        addRings(uranus, "Uranus's Rings", "resources/UranusRings.png", 37850.0f, 51250.0f, 41350.0f);

        // --- MOONS OF URANUS ---
        createBody(Astro::Puck, uranus);
        createBody(Astro::Miranda, uranus);
        createBody(Astro::Ariel, uranus);
        createBody(Astro::Umbriel, uranus);
        createBody(Astro::Titania, uranus);
        createBody(Astro::Oberon, uranus);

        // --- MOONS OF NEPTUNE ---
        createBody(Astro::Despina, neptune);
        createBody(Astro::Galatea, neptune);
        createBody(Astro::Larissa, neptune);
        createBody(Astro::Triton, neptune);
        createBody(Astro::Proteus, neptune);
        createBody(Astro::Nereid, neptune);

        // --- OUTER DWARF PLANETS AND MOONS ---
        CelestialBody* pluto = createBody(Astro::Pluto, sun);
        createBody(Astro::Charon, pluto);

        createBody(Astro::Haumea, sun);
        createBody(Astro::Makemake, sun);
        createBody(Astro::Eris, sun);

        createBody(Astro::Quaoar, sun);
        createBody(Astro::Orcus, sun);
        createBody(Astro::Gonggong, sun);
        createBody(Astro::Sedna, sun);
        createBody(Astro::Arrokoth, sun)->setRadii(glm::vec3(18.0f, 5.0f, 10.0f));   // 36 x 20 x 10 km, mesh x, z, y

        // --- COMETS --- nuclei as ellipsoids, long axis along mesh x.
        comets.push_back(createBody(Astro::Halley, sun));
        comets.back()->setRadii(glm::vec3(7.65f, 3.6f, 3.6f));
        comets.push_back(createBody(Astro::Encke, sun));
        comets.push_back(createBody(Astro::Tempel1, sun));
        comets.back()->setRadii(glm::vec3(3.8f, 2.45f, 2.45f));
        comets.push_back(createBody(Astro::ChuryumovGerasimenko, sun));   // radii from pck00011
        comets.push_back(createBody(Astro::Hartley2, sun));
        comets.back()->setRadii(glm::vec3(1.1f, 0.35f, 0.35f));
        comets.push_back(createBody(Astro::HaleBopp, sun));
    }

    void moveToSibling(int direction) {
        if (!currentTarget || !currentTarget->getParent()) return;

        const auto& siblings = currentTarget->getParent()->getSatellites();
        const auto position = std::find(siblings.begin(), siblings.end(), currentTarget);
        if (position == siblings.end()) return;

        const int index = static_cast<int>(std::distance(siblings.begin(), position));
        const int count = static_cast<int>(siblings.size());

        for (int i = index + direction; i >= 0 && i < count; i += direction) {
            if (siblings[i]->isNavigable()) {
                currentTarget = siblings[i];
                recenterOnTarget();
                return;
            }
        }
    }
};
