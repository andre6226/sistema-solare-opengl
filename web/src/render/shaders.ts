// All WebGL2 (GLSL ES 3.00) shaders ported 1:1 from SolarSystem/*.vert and *.frag.
// Three.js RawShaderMaterial with glslVersion: THREE.GLSL3 prepends `#version 300 es`.

export const BASE_VERT = /* glsl */ `
precision highp float;
precision highp int;

in vec3 position;
in vec3 normal;
in vec2 uv;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;
uniform int  bodyType;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vTexCoord;

const int BODY_SKY = 3;

void main() {
    vTexCoord = uv;

    if (bodyType == BODY_SKY) {
        vec3 dir = mat3(uView) * normalize(mat3(uModel) * position);
        vec4 clip = uProjection * vec4(dir, 1.0);
        gl_Position = vec4(clip.xy, 0.0, clip.w);
        return;
    }

    vec4 worldPos = uModel * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(uNormalMatrix * normal);

    vec4 clipPos = uProjection * (uView * worldPos);

    // Logarithmic depth matching SolarSystem/base.vert for 5 km -> 3e10 km range.
    if (clipPos.w > 0.0) {
        const float Fcoef = 2.0 / log2(3.0e10 + 1.0);
        clipPos.z = (log2(max(1e-6, 1.0 + clipPos.w)) * Fcoef - 1.0) * clipPos.w;
    }

    gl_Position = clipPos;
}
`;

export const BASE_FRAG = /* glsl */ `
precision highp float;
precision highp int;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vTexCoord;

out vec4 FragColor;

const int BODY_PLANET     = 0;
const int BODY_SUN        = 1;
const int BODY_RING       = 2;
const int BODY_SKY        = 3;
const int BODY_SUN_GLOW   = 4;
const int BODY_COMET_TAIL = 5;

uniform int bodyType;

uniform vec3 cameraPos;
uniform vec3 lightPos;
uniform sampler2D bodyTexture;

uniform vec3  parentCenter;
uniform float parentRadius;
uniform float parentPolarRadius;

uniform sampler2D ringTexture;
uniform vec3  ringCenter;
uniform vec3  ringNormal;
uniform float ringOuterRadius;

uniform float sunRadius;
uniform int   shadowCasterCount;
uniform vec3  shadowCasterPos[8];
uniform float shadowCasterRadius[8];
uniform float shadowCasterSoft[8];
uniform float casterHasAtmosphere;
uniform float airless;
uniform vec2  cometTail;

uniform sampler2D cloudTexture;
uniform float hasClouds;
uniform sampler2D nightTexture;
uniform float hasNight;
uniform vec3  bodyPole;
uniform vec3  atmoColor;

const float HAZE_TAU = 0.05;
const float TWILIGHT = 0.012;
const float CLOUD_HEIGHT = 8.0 / 6371.0;

uniform float ringInner;
uniform float ringDustBelow;
const float RING_OUTER = 1.0;
const float MILKY_WAY_GAIN = 0.3;

const vec3 SUN_COLOR = vec3(1.0, 0.879, 0.822);

const int UMBRA_ROWS = 61;
const vec4 UMBRA_LIMB[61] = vec4[61](
    vec4(0.0000e+00, 0.0000e+00, 0.0000e+00, 1.893084e-02),
    vec4(0.0000e+00, 0.0000e+00, 0.0000e+00, 1.747702e-02),
    vec4(0.0000e+00, 0.0000e+00, 0.0000e+00, 1.592543e-02),
    vec4(1.3026e-04, 9.2729e-06, 0.0000e+00, 1.448782e-02),
    vec4(1.3283e-03, 1.5935e-04, 0.0000e+00, 1.315838e-02),
    vec4(4.9175e-03, 8.3621e-04, 0.0000e+00, 1.192897e-02),
    vec4(1.1636e-02, 2.6068e-03, 0.0000e+00, 1.079634e-02),
    vec4(2.1603e-02, 6.1438e-03, 0.0000e+00, 9.754559e-03),
    vec4(3.4440e-02, 1.2173e-02, 0.0000e+00, 8.801272e-03),
    vec4(4.9264e-02, 2.1356e-02, 1.2606e-03, 7.937532e-03),
    vec4(6.4736e-02, 3.4121e-02, 5.0428e-03, 7.175842e-03),
    vec4(7.9312e-02, 5.0595e-02, 1.2977e-02, 6.761356e-03),
    vec4(9.1322e-02, 7.0230e-02, 2.7355e-02, 5.761370e-03),
    vec4(9.8829e-02, 9.0362e-02, 4.8919e-02, 4.899375e-03),
    vec4(1.0124e-01, 1.0848e-01, 7.7001e-02, 4.169351e-03),
    vec4(1.0082e-01, 1.2459e-01, 1.1088e-01, 3.550367e-03),
    vec4(1.0054e-01, 1.4061e-01, 1.5109e-01, 3.025001e-03),
    vec4(1.0140e-01, 1.5699e-01, 1.9678e-01, 2.578808e-03),
    vec4(1.0434e-01, 1.7444e-01, 2.4685e-01, 2.199845e-03),
    vec4(1.1034e-01, 1.9385e-01, 3.0013e-01, 1.878461e-03),
    vec4(1.2037e-01, 2.1629e-01, 3.5551e-01, 1.614441e-03),
    vec4(1.3553e-01, 2.4280e-01, 4.1186e-01, 1.368860e-03),
    vec4(1.5702e-01, 2.7428e-01, 4.6760e-01, 1.161254e-03),
    vec4(1.8612e-01, 3.1154e-01, 5.2180e-01, 9.860604e-04),
    vec4(2.2403e-01, 3.5509e-01, 5.7364e-01, 8.380573e-04),
    vec4(2.7158e-01, 4.0493e-01, 6.2243e-01, 7.129122e-04),
    vec4(3.2893e-01, 4.6045e-01, 6.6763e-01, 6.069799e-04),
    vec4(3.9519e-01, 5.2034e-01, 7.0887e-01, 5.172551e-04),
    vec4(4.6832e-01, 5.8263e-01, 7.4597e-01, 4.411978e-04),
    vec4(5.4517e-01, 6.4495e-01, 7.7894e-01, 3.767044e-04),
    vec4(6.2196e-01, 7.0482e-01, 8.0797e-01, 3.220408e-04),
    vec4(6.9490e-01, 7.6002e-01, 8.3339e-01, 2.758478e-04),
    vec4(7.6081e-01, 8.0893e-01, 8.5561e-01, 2.389576e-04),
    vec4(8.1759e-01, 8.5062e-01, 8.7503e-01, 2.023698e-04),
    vec4(8.6429e-01, 8.8481e-01, 8.9174e-01, 1.716050e-04),
    vec4(9.0114e-01, 9.1195e-01, 9.0612e-01, 1.458045e-04),
    vec4(9.2912e-01, 9.3290e-01, 9.1852e-01, 1.241186e-04),
    vec4(9.4967e-01, 9.4870e-01, 9.2922e-01, 1.058549e-04),
    vec4(9.6433e-01, 9.6042e-01, 9.3846e-01, 9.044132e-05),
    vec4(9.7455e-01, 9.6902e-01, 9.4645e-01, 7.740734e-05),
    vec4(9.8155e-01, 9.7532e-01, 9.5335e-01, 6.636042e-05),
    vec4(9.8630e-01, 9.7997e-01, 9.5932e-01, 5.698268e-05),
    vec4(9.8953e-01, 9.8344e-01, 9.6448e-01, 4.900210e-05),
    vec4(9.9174e-01, 9.8608e-01, 9.6895e-01, 4.219683e-05),
    vec4(9.9329e-01, 9.8815e-01, 9.7281e-01, 3.637681e-05),
    vec4(9.9442e-01, 9.8980e-01, 9.7616e-01, 3.138095e-05),
    vec4(9.9526e-01, 9.9114e-01, 9.7906e-01, 2.705584e-05),
    vec4(9.9591e-01, 9.9226e-01, 9.8156e-01, 2.299052e-05),
    vec4(9.9644e-01, 9.9319e-01, 9.8371e-01, 2.021887e-05),
    vec4(9.9688e-01, 9.9400e-01, 9.8561e-01, 1.778590e-05),
    vec4(9.9725e-01, 9.9471e-01, 9.8728e-01, 1.561435e-05),
    vec4(9.9758e-01, 9.9533e-01, 9.8875e-01, 1.348581e-05),
    vec4(9.9786e-01, 9.9586e-01, 9.9003e-01, 1.205276e-05),
    vec4(9.9810e-01, 9.9634e-01, 9.9118e-01, 1.077163e-05),
    vec4(9.9833e-01, 9.9677e-01, 9.9220e-01, 9.615177e-06),
    vec4(9.9852e-01, 9.9715e-01, 9.9312e-01, 8.572442e-06),
    vec4(9.9870e-01, 9.9749e-01, 9.9394e-01, 7.633263e-06),
    vec4(9.9886e-01, 9.9779e-01, 9.9466e-01, 6.788357e-06),
    vec4(9.9899e-01, 9.9806e-01, 9.9531e-01, 6.029111e-06),
    vec4(9.9912e-01, 9.9830e-01, 9.9589e-01, 5.347661e-06),
    vec4(9.9923e-01, 9.9851e-01, 9.9640e-01, 4.736833e-06)
);

const float EYE_CONTRAST = 3.0e3;

vec3 umbraRefracted(float rho, float d, float radiusKm, float alpha) {
    vec3 e = vec3(0.0);
    for (int h = 0; h < UMBRA_ROWS; ++h) {
        float rh = radiusKm + float(h);
        float b = UMBRA_LIMB[h].w - asin(min(rh / d, 1.0));
        float arc;
        if (rho * abs(b) < 1e-12) {
            arc = (rho * rho + b * b <= alpha * alpha) ? 6.2831853 : 0.0;
        } else {
            float c = (alpha * alpha - rho * rho - b * b) / (2.0 * rho * abs(b));
            arc = 6.2831853 - 2.0 * acos(clamp(c, -1.0, 1.0));
        }
        e += UMBRA_LIMB[h].rgb * (arc * rh / (d * d * 3.14159265 * alpha * alpha));
    }
    return e;
}

float discOverlap(float r1, float r2, float d) {
    if (d >= r1 + r2) return 0.0;
    float rMin = min(r1, r2);
    if (d <= abs(r1 - r2)) return 3.14159265 * rMin * rMin;
    float a1 = acos(clamp((d * d + r1 * r1 - r2 * r2) / (2.0 * d * r1), -1.0, 1.0));
    float a2 = acos(clamp((d * d + r2 * r2 - r1 * r1) / (2.0 * d * r2), -1.0, 1.0));
    return r1 * r1 * (a1 - 0.5 * sin(2.0 * a1)) + r2 * r2 * (a2 - 0.5 * sin(2.0 * a2));
}

void main() {
    if (bodyType == BODY_SUN_GLOW) {
        vec3 viewDir = normalize(cameraPos - vWorldPos);
        float ndotv  = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
        float corona = pow(ndotv, 3.2) * 0.55;
        vec3 ray = normalize(vWorldPos - cameraPos);
        if (length(cross(lightPos - cameraPos, ray)) < sunRadius) discard;
        FragColor = vec4(SUN_COLOR * corona, corona);
        return;
    }

    if (bodyType == BODY_COMET_TAIL) {
        float head = parentRadius;
        float x = vTexCoord.x;
        float y = abs(vTexCoord.y - 0.5) * 2.0;
        float s = max(x - head, 0.0) / (1.0 - head);
        vec3 c;
        float a;
        if (cometTail.x < 0.5) {
            float width = 0.02 + 0.25 * sqrt(s);
            float tail = exp(-2.5 * s) * exp(-pow(y / width, 2.0) * 5.0) * smoothstep(0.0, 0.01, s);
            float r = length(vec2((x - head) / head, y / 0.075));
            float coma = exp(-r * r * 3.0);
            c = vec3(0.45, 0.65, 1.0) * 0.45 * tail + vec3(1.0, 0.95, 0.85) * 0.9 * coma;
            a = clamp(max(tail, coma), 0.0, 1.0);
        } else {
            float yc = abs(vTexCoord.y - 0.5 - 0.5 * cometTail.y * s * s) * 2.0;
            float width = 0.05 + 0.6 * sqrt(s);
            float tail = exp(-3.5 * s) * exp(-pow(yc / width, 2.0) * 3.0) * smoothstep(0.0, 0.02, s);
            c = vec3(1.0, 0.92, 0.75) * 0.55 * tail;
            a = clamp(tail, 0.0, 1.0);
        }
        a *= airless;
        FragColor = vec4(c * airless, a);
        return;
    }

    bool isRing = (bodyType == BODY_RING);

    vec2 uv = vTexCoord;
    bool outsideAnnulus = false;

    if (isRing) {
        float dist = length(vTexCoord - vec2(0.5, 0.5)) * 2.0;
        outsideAnnulus = (dist < ringInner || dist > RING_OUTER);
        uv = vec2(clamp((dist - ringInner) / (RING_OUTER - ringInner), 0.0, 1.0), 0.5);
    }

    vec4 texColor = texture(bodyTexture, uv);

    if (isRing && (outsideAnnulus || texColor.a < 0.002)) {
        discard;
    }

    if (bodyType == BODY_SKY) {
        FragColor = vec4(texColor.rgb * MILKY_WAY_GAIN, 1.0);
        return;
    }

    if (bodyType == BODY_SUN) {
        vec3 viewDir = normalize(cameraPos - vWorldPos);
        float ndotv  = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
        float gran = 1.0 + 0.25 * (dot(texColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.406 - 1.0);
        vec3 limb = vec3(1.0) - vec3(0.58, 0.67, 0.78) * (1.0 - ndotv);
        FragColor = vec4(SUN_COLOR * limb * gran, 1.0);
        return;
    }

    vec3 normal   = normalize(vNormal);
    vec3 lightDir = normalize(lightPos - vWorldPos);
    vec3 viewDir  = normalize(cameraPos - vWorldPos);

    float sunlight = dot(cameraPos - lightPos, cameraPos - lightPos) / dot(vWorldPos - lightPos, vWorldPos - lightPos);
    sunlight = max(sunlight, 0.04 * 2.2347e16 / dot(vWorldPos - lightPos, vWorldPos - lightPos));

    vec3 albedo = texColor.rgb;

    float cosSun = dot(normal, lightDir);
    float diff = (dot(atmoColor, atmoColor) > 0.0) ? TWILIGHT * log(1.0 + exp(cosSun / TWILIGHT)) : max(cosSun, 0.0);
    if (airless > 0.5) diff = 2.0 * diff / (diff + max(dot(normal, viewDir), 0.0) + 1e-4);
    vec3 diffuse = diff * vec3(sunlight);

    vec3 halfwayDir = normalize(lightDir + viewDir);
    float spec = pow(max(dot(normal, halfwayDir), 0.0), 64.0);
    vec3 specular = spec * vec3(0.3) * diff * (1.0 - airless) * sunlight;

    vec3 ambient = vec3(0.008);

    float shadowFactor = 1.0;
    vec3 umbraLight = vec3(0.0);
    if (diff > 0.0 && shadowCasterCount > 0) {
        vec3 toSun = lightPos - vWorldPos;
        float sunAngle = asin(min(sunRadius / length(toSun), 1.0));
        for (int i = 0; i < 8; ++i) {
            if (i >= shadowCasterCount) break;
            vec3 toCaster = shadowCasterPos[i] - vWorldPos;
            if (dot(toCaster, toSun) <= 0.0) continue;
            float radius = shadowCasterRadius[i];
            float soft = shadowCasterSoft[i];
            float casterDistance = length(toCaster);
            float separation = 2.0 * asin(min(0.5 * length(toCaster / casterDistance - lightDir), 1.0));
            float maxCasterAngle = asin(min(radius * (1.0 + soft) / casterDistance, 1.0));
            if (separation < sunAngle + maxCasterAngle) {
                float hidden = 0.0;
                int layers = (soft > 0.0) ? 4 : 1;
                for (int k = 0; k < 4; ++k) {
                    if (k >= layers) break;
                    float r = radius * (1.0 + soft * (float(k) + 0.5) / float(layers));
                    hidden += discOverlap(sunAngle, asin(min(r / casterDistance, 1.0)), separation);
                }
                hidden /= float(layers) * 3.14159265 * sunAngle * sunAngle;
                shadowFactor *= 1.0 - hidden;
            }
            if (casterHasAtmosphere > 0.5) {
                float maxDeflection = max(UMBRA_LIMB[0].w, asin(min((radius + float(UMBRA_ROWS - 1)) / casterDistance, 1.0)));
                if (separation <= sunAngle + maxDeflection) {
                    umbraLight = umbraRefracted(separation, casterDistance, radius, sunAngle);
                }
            }
        }
    }

    if (casterHasAtmosphere > 0.5) {
        float lum = shadowFactor + dot(umbraLight, vec3(0.2126, 0.7152, 0.0722));
        float scale = lum > 0.0 ? log(1.0 + EYE_CONTRAST * lum) / (log(1.0 + EYE_CONTRAST) * lum) : 0.0;
        shadowFactor *= scale;
        umbraLight *= scale * diff * sunlight;
    }

    if (ringOuterRadius > 0.0) {
        vec3 toSun = normalize(lightPos - vWorldPos);
        float t = dot(ringCenter - vWorldPos, ringNormal) / dot(toSun, ringNormal);
        float r = length(vWorldPos + toSun * t - ringCenter) / ringOuterRadius;
        vec4 ring = texture(ringTexture, vec2(clamp((r - ringInner) / (RING_OUTER - ringInner), 0.0, 1.0), 0.5));
        bool opaque = ring.a >= 0.002;
        if (t > 0.0 && r >= ringInner && r <= RING_OUTER && opaque) {
            float blocked = 1.0 - exp(log(max(1.0 - ring.a, 0.002)) / max(abs(dot(toSun, ringNormal)), 0.002));
            shadowFactor *= 1.0 - blocked;
            umbraLight += vec3(0.06) * blocked * diff * sunlight;
        }
    }
    diffuse *= shadowFactor;
    specular *= shadowFactor;

    if (isRing) {
        vec3 pole = normalize(vNormal);
        float stretch = parentRadius / max(parentPolarRadius, 1.0) - 1.0;
        vec3 o = vWorldPos - parentCenter;
        vec3 d = normalize(lightPos - vWorldPos);
        o += stretch * dot(o, pole) * pole;
        d += stretch * dot(d, pole) * pole;
        float tClosest = -dot(o, d) / dot(d, d);
        float miss = length(o + d * max(tClosest, 0.0));
        float inShadow = (tClosest > 0.0) ? 1.0 - smoothstep(parentRadius * 0.995, parentRadius * 1.003, miss) : 0.0;

        float a = texColor.a;
        float tau = -log(max(1.0 - a, 0.002));
        float sunUp = dot(pole, lightDir), eyeUp = dot(pole, viewDir);
        float mu0 = max(abs(sunUp), 0.002), mu = max(abs(eyeUp), 0.02);
        float litFace = mu0 / (mu + mu0) * (1.0 - exp(-tau * (1.0 / mu + 1.0 / mu0)));
        float farFace = (abs(mu - mu0) > 1e-3)
            ? mu0 / (mu0 - mu) * (exp(-tau / mu0) - exp(-tau / mu))
            : tau / mu * exp(-tau / mu);
        float sameSide = smoothstep(-0.01, 0.01, eyeUp * sign(sunUp));
        float glow = mix(farFace, litFace, sameSide) / max(0.5 * (1.0 - exp(-4.0 * tau)), 1e-4);
        float seen = 1.0 - exp(-tau / mu);

        float phase = acos(clamp(dot(lightDir, viewDir), -1.0, 1.0));
        float dust = step(length(vTexCoord - vec2(0.5)) * 2.0, ringDustBelow);
        glow *= mix(1.0 + 0.4 * exp(-phase / 0.05), 0.3 + 40.0 * exp(-(3.14159265 - phase) / 0.15), dust);

        float dc = max(length(o), parentRadius);
        float planetLit = 0.5 * (1.0 + dot(-normalize(o), normalize(lightPos - parentCenter)));
        float mu0s = 0.42 * parentRadius / dc;
        float shine = 0.34 * planetLit * 0.5 * (parentRadius * parentRadius) / (dc * dc)
                    * mu0s / (mu + mu0s) * (1.0 - exp(-tau * (1.0 / mu + 1.0 / mu0s))) / max(0.5 * (1.0 - exp(-4.0 * tau)), 1e-4);

        vec3 radiance = albedo * 1.2 * (glow * (1.0 - inShadow) + shine) * a * sunlight;
        FragColor = vec4(radiance / max(seen, 1e-3), seen);
        return;
    }

    vec3 color;
    if (hasClouds > 0.5) {
        float water = (albedo.b > 1.5 * albedo.r && albedo.b > albedo.g && albedo.b < 0.05) ? 1.0 : 0.0;
        float cloud = texture(cloudTexture, vTexCoord).r;
        float cosZ = dot(normal, lightDir);
        vec3 east = cross(bodyPole, normal);
        float cosLat = length(east);
        vec3 slant = (lightDir - normal * cosZ) / max(cosZ, 0.05) * CLOUD_HEIGHT;
        vec2 shift = vec2(
            dot(slant, east / max(cosLat, 1e-3)) / (6.2831853 * max(cosLat, 0.05)),
            dot(slant, cross(normal, east / max(cosLat, 1e-3))) / 3.14159265
        );
        float cloudShadow = (cosZ > 0.0) ? textureLod(cloudTexture, vTexCoord + shift, 2.0).r : 0.0;
        vec3 ground = (ambient + diffuse * (1.0 - 0.55 * cloudShadow) + umbraLight) * albedo + specular * water * (1.0 - cloudShadow);
        vec3 light = ambient + diffuse + umbraLight;
        color = mix(ground, light * vec3(0.92), cloud);
        float mu = max(dot(normal, viewDir), 0.0);
        color += (diffuse + umbraLight) * vec3(0.010, 0.024, 0.065) * (1.0 + 2.0 * (1.0 - mu)) * (1.0 - 0.6 * cloud);
        if (hasNight > 0.5) {
            float dark = 1.0 - smoothstep(-0.10, 0.05, cosZ);
            color += texture(nightTexture, vTexCoord).r * vec3(1.0, 0.72, 0.40) * 0.35 * dark * (1.0 - 0.85 * cloud);
        }
    } else {
        color = (ambient + diffuse + umbraLight) * albedo + specular;
    }

    if (dot(atmoColor, atmoColor) > 0.0) {
        float mu = max(dot(normal, viewDir), 0.01);
        float mu0 = diff;
        float haze = mu0 / (mu0 + mu) * (1.0 - exp(-HAZE_TAU * (1.0 / mu + 1.0 / max(mu0, 1e-4))));
        color += atmoColor * haze * shadowFactor * sunlight;
    }

    FragColor = vec4(color, texColor.a);
}
`;

export const STARS_VERT = /* glsl */ `
precision highp float;

in vec3 aDir;
in vec3 aPm;
in float aMag;
in vec3 aColor;

uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uIcrfToWorld;
uniform float uYearsSinceJ2000;
uniform float uPixelRatio;

out vec3 vColor;
out float vPeak;
out float vSigma;
out float vSize;

const float SATURATION_MAG = 3.0;
const float SIGMA_PX = 0.7;

void main() {
    vec3 dir = uIcrfToWorld * normalize(aDir + aPm * uYearsSinceJ2000);
    vec4 clip = uProjection * vec4(mat3(uView) * dir, 1.0);
    gl_Position = vec4(clip.xy, 0.0, clip.w);
    float flux = pow(10.0, -0.4 * (aMag - SATURATION_MAG));
    vPeak = min(flux, 1.0);
    vSigma = SIGMA_PX * uPixelRatio * sqrt(max(flux, 1.0));
    vSize = 2.0 * ceil(3.0 * vSigma) + 1.0;
    gl_PointSize = vSize;
    vColor = aColor;
}
`;

export const STARS_FRAG = /* glsl */ `
precision highp float;

in vec3 vColor;
in float vPeak;
in float vSigma;
in float vSize;

out vec4 FragColor;

void main() {
    float r = length(gl_PointCoord - 0.5) * vSize;
    FragColor = vec4(vColor * vPeak * exp(-0.5 * r * r / (vSigma * vSigma)), 1.0);
}
`;

export const BELT_VERT = /* glsl */ `
precision highp float;

in vec4 aElements;
in vec3 aPhase;

uniform mat4 uView;
uniform mat4 uProjection;
uniform vec3 uSunPos;
uniform float uDaysSinceEpoch;
uniform mat3 uEclipticToWorld;
uniform float uPixelRatio;

out float vFade;

void main() {
    float a = aElements.x, e = aElements.y, inc = aElements.z, node = aElements.w, w = aPhase.x;
    float M = mod(aPhase.y + aPhase.z * uDaysSinceEpoch, 6.2831853);
    float E = M + e * sin(M);
    for (int k = 0; k < 5; ++k) E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
    float x = a * (cos(E) - e), y = a * sqrt(1.0 - e * e) * sin(E);
    float cO = cos(node), sO = sin(node), cw = cos(w), sw = sin(w), ci = cos(inc), si = sin(inc);
    vec3 P = vec3(cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si);
    vec3 Q = vec3(-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si);
    vec3 worldPos = uSunPos + uEclipticToWorld * ((P * x + Q * y) * 1.495978707e8);

    vec4 viewPos = uView * vec4(worldPos, 1.0);
    vFade = clamp(-viewPos.z / 2.0e6 - 0.5, 0.0, 1.0);
    vec4 clipPos = uProjection * viewPos;
    if (clipPos.w > 0.0) {
        const float Fcoef = 2.0 / log2(3.0e10 + 1.0);
        clipPos.z = (log2(max(1e-6, 1.0 + clipPos.w)) * Fcoef - 1.0) * clipPos.w;
    }
    gl_Position = clipPos;
    gl_PointSize = max(1.0, uPixelRatio);
}
`;

export const BELT_FRAG = /* glsl */ `
precision highp float;

in float vFade;
uniform float uBeltAlpha;
out vec4 FragColor;

void main() {
    FragColor = vec4(0.62, 0.56, 0.48, 0.45 * vFade * uBeltAlpha);
}
`;

export const ORBIT_VERT = /* glsl */ `
precision highp float;

in vec3 position;

uniform mat4 uView;
uniform mat4 uProjection;

void main() {
    vec4 clipPos = uProjection * (uView * vec4(position, 1.0));
    if (clipPos.w > 0.0) {
        const float Fcoef = 2.0 / log2(3.0e10 + 1.0);
        clipPos.z = (log2(max(1e-6, 1.0 + clipPos.w)) * Fcoef - 1.0) * clipPos.w;
    }
    gl_Position = clipPos;
}
`;

export const ORBIT_FRAG = /* glsl */ `
precision highp float;

uniform vec4 uOrbitColor;
out vec4 FragColor;

void main() {
    FragColor = uOrbitColor;
}
`;

export const SKY_LINES_VERT = /* glsl */ `
precision highp float;

in vec3 aDir;

uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uIcrfToWorld;

void main() {
    vec4 clip = uProjection * vec4(mat3(uView) * (uIcrfToWorld * aDir), 1.0);
    gl_Position = vec4(clip.xy, 0.0, clip.w);
}
`;

export const SKY_LINES_FRAG = /* glsl */ `
precision highp float;

uniform vec4 uColor;
out vec4 FragColor;

void main() {
    FragColor = uColor;
}
`;

// Fullscreen triangle converting our linear RGBA16F render target to sRGB on the canvas,
// matching desktop OpenGL GL_FRAMEBUFFER_SRGB so every additive/alpha pass blends in linear light.
export const SRGB_BLIT_VERT = /* glsl */ `
precision highp float;

out vec2 vUv;

void main() {
    vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    vUv = 0.5 * pos + 0.5;
    gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const SRGB_BLIT_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
uniform sampler2D uSource;
out vec4 FragColor;

vec3 linearToSrgb(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
    vec4 c = texture(uSource, vUv);
    FragColor = vec4(linearToSrgb(c.rgb), 1.0);
}
`;
