#pragma once
#include "../glad/gl.h"
#include <SFML/Graphics.hpp>
#include <glm/glm.hpp>
#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

// Anisotropic filtering is an extension in OpenGL 3.3 (core only from 4.6), and
// the glad loader here was generated without extensions, so the two enums are
// spelled out. Support is probed at runtime rather than assumed.
#ifndef GL_TEXTURE_MAX_ANISOTROPY_EXT
#define GL_TEXTURE_MAX_ANISOTROPY_EXT     0x84FE
#define GL_MAX_TEXTURE_MAX_ANISOTROPY_EXT 0x84FF
#endif

class Texture {
public:
    GLuint ID = 0;
    glm::vec3 tint{0.9f, 0.9f, 0.9f};
    size_t vramBytes = 0;
    static inline int sizeLimit = 1 << 30;   // --max-texture, for a GPU whose driver never reports running out
    // Resident texture memory across all Texture instances (including sky ~171 MB,
    // Sun ~11 MB and rings ~1.5 MB). 640 MB leaves ~456 MB for lazy body maps:
    // enough for Earth (8K colour + 8K R8 clouds + 8K night = 385 MB) + Moon (43 MB)
    // together, while evicting older bodies in LRU order across a full tour.
    static inline size_t totalVramBytes = 0;
    static constexpr size_t vramBudget = size_t(640) * 1024 * 1024;

    // srgb = false for data maps (Earth's cloud opacity), which must be filtered and
    // mipmapped as stored: averaged in linear light, a grey opacity map swells into halos.
    // singleChannel = true uploads linear masks as GL_R8 (1 byte/texel instead of 4).
    explicit Texture(const std::string& path, bool srgb = true, bool singleChannel = false) {

        sf::Image image;
        if (!image.loadFromFile(path)) {
            std::cerr << "ERROR: could not load texture at: " << path << std::endl;
            ID = 0;
            return;
        }
        // Image files store the top row first, OpenGL expects the bottom row
        // first, so the rows are flipped once at load time.
        image.flipVertically();

        glGenTextures(1, &ID);
        glBindTexture(GL_TEXTURE_2D, ID);
        // Longitude wraps, latitude does not. With GL_REPEAT on T the filter
        // blended the top row of the map into the bottom one, smearing the
        // south pole across the north and leaving a discoloured ring at both.
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);

        // Where the meridians of a UV sphere converge, one texel footprint
        // covers a wide, razor-thin strip. An isotropic filter has to pick a
        // single mip level for both axes, and the compromise is what draws the
        // radial streaks at the poles. Anisotropic filtering samples along the
        // long axis instead and removes them.
        const float anisotropy = maxAnisotropy();
        if (anisotropy > 1.0f) {
            glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
        }

        const sf::Vector2u size = image.getSize();

        // Compute a bright representative tint from the texture so distant
        // planet beacons carry each body's recognizable colour.
        const auto* bytes = image.getPixelsPtr();
        if (bytes && size.x > 0 && size.y > 0) {
            glm::vec3 sum(0.0f);
            int count = 0;
            const unsigned int stepX = std::max(1u, size.x / 16u);
            const unsigned int stepY = std::max(1u, size.y / 8u);
            for (unsigned int y = stepY / 2; y < size.y; y += stepY) {
                for (unsigned int x = stepX / 2; x < size.x; x += stepX) {
                    const std::size_t idx = (static_cast<std::size_t>(y) * size.x + x) * 4u;
                    sum += glm::vec3(bytes[idx], bytes[idx + 1], bytes[idx + 2]) / 255.0f;
                    ++count;
                }
            }
            if (count > 0) {
                glm::vec3 avg = sum / static_cast<float>(count);
                float peak = std::max({avg.r, avg.g, avg.b, 0.01f});
                tint = glm::mix(avg / peak, glm::vec3(1.0f), 0.25f);
            }
        }

        // GL_SRGB8_ALPHA8, not GL_RGBA: photographic textures are authored in
        // sRGB, so sampling them raw meant doing the lighting maths on
        // non-linear values. The hardware now decodes each texel to linear on
        // sampling, and GL_FRAMEBUFFER_SRGB re-encodes on write. Only the three
        // colour channels are converted; alpha stays linear, which is what the
        // ring cutout needs.
        // All the maps at full size take ~1.8 GB of video memory, more than an old
        // integrated GPU has: there they came out blank. Past the GPU's size limit, or
        // once a map has not fitted, every map from then on is loaded at half size.
        static const GLint maxSize = [] { GLint s = 0; glGetIntegerv(GL_MAX_TEXTURE_SIZE, &s); return std::min(s, sizeLimit); }();
        static unsigned int halvings = 0;
        for (unsigned int i = 0; i < halvings && image.getSize().y > 64; ++i) image = halve(image);
        while (image.getSize().x > unsigned(maxSize) || image.getSize().y > unsigned(maxSize)) image = halve(image);
        const bool uploadR8 = singleChannel && !srgb;
        const GLint internalFormat = uploadR8 ? GL_R8 : (srgb ? GL_SRGB8_ALPHA8 : GL_RGBA8);
        const GLenum uploadFormat  = uploadR8 ? GL_RED : GL_RGBA;
        const size_t bytesPerTexel = uploadR8 ? 1u : 4u;

        if (uploadR8) glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
        for (;;) {
            while (glGetError() != GL_NO_ERROR) { }
            if (uploadR8) {
                const sf::Vector2u sz = image.getSize();
                const std::uint8_t* rgba = image.getPixelsPtr();
                std::vector<std::uint8_t> red(static_cast<size_t>(sz.x) * sz.y);
                for (size_t i = 0; i < red.size(); ++i) red[i] = rgba[i * 4];
                glTexImage2D(GL_TEXTURE_2D, 0, internalFormat, sz.x, sz.y,
                             0, uploadFormat, GL_UNSIGNED_BYTE, red.data());
            } else {
                glTexImage2D(GL_TEXTURE_2D, 0, internalFormat, image.getSize().x, image.getSize().y,
                             0, uploadFormat, GL_UNSIGNED_BYTE, image.getPixelsPtr());
            }
            glGenerateMipmap(GL_TEXTURE_2D);
            const GLenum error = glGetError();
            if (error == GL_NO_ERROR || image.getSize().y <= 64) break;
            std::cerr << "[texture] " << path << " " << image.getSize().x << "x" << image.getSize().y
                      << " does not fit in video memory (GL error 0x" << std::hex << error << std::dec
                      << "): this and the next maps at half size" << std::endl;
            image = halve(image);
            ++halvings;
        }
        if (uploadR8) glPixelStorei(GL_UNPACK_ALIGNMENT, 4);

        // Actual uploaded texel size plus mipmap chain (~4/3x).
        vramBytes = static_cast<size_t>(image.getSize().x) * image.getSize().y * bytesPerTexel * 4 / 3;
        totalVramBytes += vramBytes;

        glBindTexture(GL_TEXTURE_2D, 0);
    }

    ~Texture() {
        if (ID != 0) {
            glDeleteTextures(1, &ID);
            totalVramBytes -= vramBytes;
        }
    }

    // The texture owns an OpenGL handle: a copy would delete it twice.
    // Moving is allowed and leaves the source object empty.
    Texture(const Texture&)            = delete;
    Texture& operator=(const Texture&) = delete;

    Texture(Texture&& other) noexcept : ID(other.ID), tint(other.tint), vramBytes(other.vramBytes) {
        other.ID = 0;
        other.vramBytes = 0;
    }

    Texture& operator=(Texture&& other) noexcept {
        if (this != &other) {
            if (ID != 0) {
                glDeleteTextures(1, &ID);
                totalVramBytes -= vramBytes;
            }
            ID = other.ID;
            tint = other.tint;
            vramBytes = other.vramBytes;
            other.ID = 0;
            other.vramBytes = 0;
        }
        return *this;
    }

    // Half the size in each direction, each texel the mean of four.
    static sf::Image halve(const sf::Image& in) {
        const sf::Vector2u s = in.getSize(), h{std::max(1u, s.x / 2), std::max(1u, s.y / 2)};
        const std::uint8_t* p = in.getPixelsPtr();
        std::vector<std::uint8_t> out(std::size_t(h.x) * h.y * 4);
        for (unsigned int y = 0; y < h.y; ++y)
            for (unsigned int x = 0; x < h.x; ++x)
                for (unsigned int c = 0; c < 4; ++c) {
                    const auto at = [&](unsigned int dx, unsigned int dy) {
                        return unsigned(p[(std::size_t(std::min(2 * y + dy, s.y - 1)) * s.x + std::min(2 * x + dx, s.x - 1)) * 4 + c]);
                    };
                    out[(std::size_t(y) * h.x + x) * 4 + c] = std::uint8_t((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1) + 2) / 4);
                }
        return sf::Image(h, out.data());
    }

    // Queried once. If the extension is missing the query raises GL_INVALID_ENUM
    // and leaves the value at 1, which disables the code path.
    static float maxAnisotropy() {
        static const float value = [] {
            GLfloat limit = 1.0f;
            glGetFloatv(GL_MAX_TEXTURE_MAX_ANISOTROPY_EXT, &limit);
            while (glGetError() != GL_NO_ERROR) { }
            return (limit > 1.0f) ? limit : 1.0f;
        }();
        return value;
    }

    void bind(unsigned int unit = 0) const {
        glActiveTexture(GL_TEXTURE0 + unit);
        glBindTexture(GL_TEXTURE_2D, ID);
    }

    // Shared 1x1 neutral texture bound when a distant body's map is not resident.
    static GLuint fallbackId() {
        static const GLuint id = [] {
            GLuint t = 0;
            glGenTextures(1, &t);
            glBindTexture(GL_TEXTURE_2D, t);
            const GLubyte px[4] = {204, 204, 204, 255};
            glTexImage2D(GL_TEXTURE_2D, 0, GL_SRGB8_ALPHA8, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
            glBindTexture(GL_TEXTURE_2D, 0);
            return t;
        }();
        return id;
    }
};
