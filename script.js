import * as THREE from "three";

/* ==========================================================================
   Deterministic Seeded PRNG (balanced 360° floral layout every load)
   ========================================================================== */
function createRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ==========================================================================
   Hybrid 3D Velvet Tulip Bouquet + Synchronized Sparkling Particle Shell
   (1 draw call for smooth velvety 3D tulips/leaves/stems + 1 draw call for ~48k glitter particles)
   ========================================================================== */
function buildHybridTulipBouquet() {
    const rng = createRng(20261206);

    // --- Arrays for Merged Smooth Velvety 3D Mesh ---
    const mPos = [];
    const mNorm = [];
    const mUv = [];
    const mPivot = [];
    const mAxis = [];
    const mBloom = []; // x: maxOpen, y: delay, z: partType (0=petal,1=stem/leaf,2=ribbon,3=stamen), w: shadeVar
    const mSway = [];
    const mIndices = [];
    let mVertexOffset = 0;

    // --- Arrays for Synchronized Sparkling Particle Shell ---
    const pPos = [];
    const pScatter = [];
    const pCol = [];
    const pSize = [];
    const pPivot = [];
    const pAxis = [];
    const pBloom = []; // x: maxOpen, y: delay, z: kind (0=surface,1=rim,2=stamen,3=leaf/stem,4=peelingDust), w: rand
    const pSway = [];

    const zeroPivot = new THREE.Vector3(0, 0, 0);
    const defaultAxis = new THREE.Vector3(1, 0, 0);
    const gatherPoint = new THREE.Vector3(0, -1.92, 0);

    // Particle Palette (Crisp snowy-white rims, radiant pink-magenta glitter, jade-mint edges, gold stamens)
    const colRimWhite = new THREE.Color(0xffffff);
    const colBlushGlow = new THREE.Color(0xffc6e4);
    const colHotPink = new THREE.Color(0xff4da6);
    const colDeepMagenta = new THREE.Color(0xd91c78);
    const colLeafEdge = new THREE.Color(0x98ffb0);
    const colLeafMid = new THREE.Color(0x3ad674);
    const colPollenGold = new THREE.Color(0xffd858);
    const colPollenWhite = new THREE.Color(0xfffbe0);

    function pushParticle({ pos, r, g, b, size, pivot, axis, maxOpen = 0, delay = 0, kind = 0, sway = 0.5 }) {
        pPos.push(pos.x, pos.y, pos.z);

        // Swirling galaxy scatter position for Clip-2 / Stage-4 convergence intro
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        const rad = 5.2 + Math.pow(rng(), 0.72) * 8.8;
        pScatter.push(
            Math.sin(phi) * Math.cos(theta) * rad * 1.18,
            Math.cos(phi) * rad * 0.88 + 0.35,
            Math.sin(phi) * Math.sin(theta) * rad
        );

        pCol.push(r, g, b);
        pSize.push(size);
        pPivot.push(pivot.x, pivot.y, pivot.z);
        pAxis.push(axis.x, axis.y, axis.z);
        pBloom.push(maxOpen, delay, kind, rng());
        pSway.push(sway);
    }

    /**
     * Evaluate authentic 3D Dutch Tulip cupped petal point in local petal coordinates
     * u in [-1, 1], v in [0, 1]
     */
    function evalTulipPetalLocal(u, v, widthScale, heightScale, cupDepth, isInner) {
        const vAdj = Math.min(1, Math.pow(Math.max(0, v), 0.78));
        const belly = Math.pow(Math.sin(vAdj * Math.PI), 0.72);
        const halfW = (0.085 + 0.43 * belly) * widthScale;

        const x = u * halfW;
        const y = v * (1.46 * heightScale) - 0.045 * (u * u) * v * heightScale;

        const baseRadius = isInner ? 0.05 : 0.092;
        const bellyOut = Math.sin(v * Math.PI) * (0.33 * heightScale) + Math.pow(v, 1.35) * (0.075 * heightScale);
        const tipCurl = Math.pow(Math.max(0, v - 0.62) / 0.38, 2.0) * (-0.072 * heightScale);
        const spoonCup = -cupDepth * (u * u) * Math.sin(v * Math.PI * 0.96);

        const z = baseRadius + bellyOut + tipCurl + spoonCup;
        return new THREE.Vector3(x, y, z);
    }

    /**
     * Append a parametric surface grid into the merged 3D Velvet Mesh with analytical normals
     */
    function appendParametricMesh({
        segU,
        segV,
        evalPointWorld,
        pivot,
        axis,
        maxOpen,
        delay,
        partType,
        shadeVar,
        evalSway,
    }) {
        const grid = [];
        for (let iv = 0; iv <= segV; iv++) {
            const v = iv / segV;
            const row = [];
            for (let iu = 0; iu <= segU; iu++) {
                const u = iu / segU;
                row.push(evalPointWorld(u, v));
            }
            grid.push(row);
        }

        const startOffset = mVertexOffset;
        const duVec = new THREE.Vector3();
        const dvVec = new THREE.Vector3();
        const nVec = new THREE.Vector3();

        for (let iv = 0; iv <= segV; iv++) {
            const v = iv / segV;
            for (let iu = 0; iu <= segU; iu++) {
                const u = iu / segU;
                const p = grid[iv][iu];

                const pU0 = grid[iv][Math.max(0, iu - 1)];
                const pU1 = grid[iv][Math.min(segU, iu + 1)];
                const pV0 = grid[Math.max(0, iv - 1)][iu];
                const pV1 = grid[Math.min(segV, iv + 1)][iu];

                duVec.subVectors(pU1, pU0);
                dvVec.subVectors(pV1, pV0);
                nVec.crossVectors(duVec, dvVec);
                if (nVec.lengthSq() < 1e-10) {
                    nVec.set(0, 1, 0);
                } else {
                    nVec.normalize();
                }

                mPos.push(p.x, p.y, p.z);
                mNorm.push(nVec.x, nVec.y, nVec.z);
                mUv.push(u, v);
                mPivot.push(pivot.x, pivot.y, pivot.z);
                mAxis.push(axis.x, axis.y, axis.z);
                mBloom.push(maxOpen, delay, partType, shadeVar);
                mSway.push(evalSway(u, v));
                mVertexOffset += 1;
            }
        }

        for (let iv = 0; iv < segV; iv++) {
            for (let iu = 0; iu < segU; iu++) {
                const a = startOffset + iv * (segU + 1) + iu;
                const b = a + 1;
                const c = a + (segU + 1);
                const d = c + 1;
                mIndices.push(a, b, d, a, d, c);
            }
        }
    }

    /**
     * Append a smooth 3D tube along a CatmullRomCurve3 into the merged Velvet Mesh
     */
    function appendTubeMesh({ curve, tubularSegs, radialSegs, radiusStart, radiusEnd, partType, shadeVar, evalSway }) {
        const frames = curve.computeFrenetFrames(tubularSegs, false);
        const startOffset = mVertexOffset;
        const p = new THREE.Vector3();
        const n = new THREE.Vector3();

        for (let i = 0; i <= tubularSegs; i++) {
            const t = i / tubularSegs;
            curve.getPointAt(t, p);
            const r = radiusStart + (radiusEnd - radiusStart) * t;
            const N = frames.normals[i];
            const B = frames.binormals[i];
            const sway = evalSway(t);

            for (let j = 0; j <= radialSegs; j++) {
                const theta = (j / radialSegs) * Math.PI * 2;
                const cosT = Math.cos(theta);
                const sinT = Math.sin(theta);

                n.set(
                    cosT * N.x + sinT * B.x,
                    cosT * N.y + sinT * B.y,
                    cosT * N.z + sinT * B.z
                ).normalize();

                mPos.push(p.x + r * n.x, p.y + r * n.y, p.z + r * n.z);
                mNorm.push(n.x, n.y, n.z);
                mUv.push(j / radialSegs, 1.0 - t);
                mPivot.push(0, 0, 0);
                mAxis.push(1, 0, 0);
                mBloom.push(0, 0, partType, shadeVar);
                mSway.push(sway);
                mVertexOffset += 1;
            }
        }

        for (let i = 0; i < tubularSegs; i++) {
            for (let j = 0; j < radialSegs; j++) {
                const a = startOffset + i * (radialSegs + 1) + j;
                const b = a + 1;
                const c = a + (radialSegs + 1);
                const d = c + 1;
                mIndices.push(a, c, d, a, d, b);
            }
        }
    }

    /**
     * Build one complete Hybrid 3D Tulip:
     * Smooth Velvety 6-Petal 3D Mesh + Sparkling White-Pink Rim Particle Aura + Golden Stamens + Curved Stem
     */
    function addHybridTulip({ headPos, azimuth, radialTilt, localSpin, scale, isBud, delay, stemEndOffset }) {
        const outDir = new THREE.Vector3(
            Math.sin(radialTilt) * Math.sin(azimuth),
            Math.cos(radialTilt),
            Math.sin(radialTilt) * Math.cos(azimuth)
        ).normalize();
        const tiltQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), outDir);
        const spinQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), localSpin);
        const headQuat = tiltQuat.multiply(spinQuat);

        const swayBase = Math.max(0.25, Math.min(1.0, (headPos.y + 2.2) / 4.6));
        const petalParticles = isBud ? 380 : 720;

        for (let layer = 0; layer < 2; layer++) {
            const isInner = layer === 0;
            const widthScale = (isInner ? 0.92 : 1.05) * (isBud ? 0.76 : 1.0);
            const heightScale = (isInner ? 0.96 : 1.02) * (isBud ? 0.92 : 1.0);
            const cupDepth = isInner ? 0.22 : 0.25;
            const maxOpen = isBud
                ? isInner
                    ? 0.08
                    : 0.14
                : isInner
                    ? 0.34
                    : 0.54;

            for (let p = 0; p < 3; p++) {
                const azim = (p * Math.PI * 2) / 3 + (isInner ? 0.0 : Math.PI / 3);
                const petalQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), azim);
                const totalQuat = headQuat.clone().multiply(petalQuat);
                const worldHingeAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(totalQuat).normalize();
                const petalDelay = delay + (isInner ? 0.14 : 0.0) + p * 0.03;

                const budClosedTilt = isInner ? -0.15 : -0.1;
                const budQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), budClosedTilt);

                // 1) Smooth 3D Velvety Tulip Petal Mesh (10x12 segments)
                appendParametricMesh({
                    segU: 10,
                    segV: 12,
                    evalPointWorld: (u01, v) => {
                        const u = u01 * 2 - 1;
                        const lp = evalTulipPetalLocal(u, v, widthScale, heightScale, cupDepth, isInner);
                        lp.applyQuaternion(budQuat).multiplyScalar(scale).applyQuaternion(totalQuat).add(headPos);
                        return lp;
                    },
                    pivot: headPos,
                    axis: worldHingeAxis,
                    maxOpen,
                    delay: petalDelay,
                    partType: 0.0,
                    shadeVar: isInner ? 0.18 : 0.85,
                    evalSway: (_u, v) => swayBase * (0.72 + v * 0.35),
                });

                // 2) Glittering Snowy-White Rim & Rose Sparkle Particle Aura hugging the 3D Velvet Petal
                for (let k = 0; k < petalParticles; k++) {
                    const role = k / petalParticles;
                    let u;
                    let v;
                    let kind = 0;
                    let c = new THREE.Color();
                    let ptSize = 2.0 * scale;

                    if (role < 0.48) {
                        // Dense Crisp Glittering White-Pink Rim Contour
                        kind = 1;
                        if (rng() < 0.72) {
                            const side = rng() > 0.5 ? 1 : -1;
                            u = side * (0.91 + rng() * 0.09);
                            v = 0.05 + rng() * 0.95;
                        } else {
                            u = (rng() * 2 - 1) * 0.98;
                            v = 0.89 + rng() * 0.11;
                        }
                        c.copy(colBlushGlow).lerp(colRimWhite, 0.62 + rng() * 0.38);
                        ptSize = (2.5 + rng() * 1.8) * scale;
                    } else if (role < 0.78) {
                        // Abundant Sparkling Surface Stardust & Vein Shimmer across velvet petal
                        kind = 0;
                        u = rng() * 2 - 1;
                        v = Math.pow(rng(), 0.72);
                        c.copy(colHotPink).lerp(colBlushGlow, 0.35 + v * 0.55);
                        if (rng() > 0.55) c.lerp(colRimWhite, 0.65 + rng() * 0.35);
                        ptSize = (2.0 + rng() * 1.55) * scale;
                    } else {
                        // Rich Fairy-Dust Sparkles gently peeling upward & outward off the petals!
                        kind = 4;
                        u = (rng() * 2 - 1) * 1.02;
                        v = 0.32 + rng() * 0.68;
                        c.copy(colBlushGlow).lerp(colRimWhite, 0.65 + rng() * 0.35);
                        ptSize = (2.1 + rng() * 1.65) * scale;
                    }

                    const lp = evalTulipPetalLocal(u, v, widthScale, heightScale, cupDepth, isInner);
                    // Distribute sparkles cleanly on BOTH outer convex face (+Z) and inner cup face (-Z)
                    if (kind === 4) {
                        lp.z += (k % 2 === 0 ? 1 : -1) * (0.045 + rng() * 0.055);
                    } else if (kind === 1) {
                        lp.z += (k % 3 === 0 ? -0.022 : 0.026) + (rng() - 0.5) * 0.012;
                    } else {
                        lp.z += k % 3 === 0 ? -(0.022 + rng() * 0.012) : 0.026 + rng() * 0.014;
                    }
                    lp.applyQuaternion(budQuat).multiplyScalar(scale).applyQuaternion(totalQuat).add(headPos);

                    pushParticle({
                        pos: lp,
                        r: c.r,
                        g: c.g,
                        b: c.b,
                        size: ptSize,
                        pivot: headPos,
                        axis: worldHingeAxis,
                        maxOpen,
                        delay: petalDelay,
                        kind,
                        sway: swayBase * (0.72 + v * 0.35),
                    });
                }
            }
        }

        // Golden Luminous Stamens nested inside open tulips (both 3D filaments/anthers & pollen glitter)
        if (!isBud) {
            for (let s = 0; s < 6; s++) {
                const ang = (s / 6) * Math.PI * 2 + 0.3;
                const rTop = 0.16 * scale;
                const hTop = 0.72 * scale;
                const tipWorld = new THREE.Vector3(Math.cos(ang) * rTop, 0.08 * scale + hTop, Math.sin(ang) * rTop)
                    .applyQuaternion(headQuat)
                    .add(headPos);

                // Smooth tiny 3D stamen stalk
                const sCurve = new THREE.CatmullRomCurve3([
                    headPos.clone().add(new THREE.Vector3(0, 0.06 * scale, 0).applyQuaternion(headQuat)),
                    tipWorld,
                ]);
                appendTubeMesh({
                    curve: sCurve,
                    tubularSegs: 4,
                    radialSegs: 5,
                    radiusStart: 0.014 * scale,
                    radiusEnd: 0.024 * scale,
                    partType: 3.0,
                    shadeVar: 0.8,
                    evalSway: () => swayBase * 0.85,
                });

                // Glowing golden pollen sparkles around each anther tip
                for (let a = 0; a < 14; a++) {
                    const jitter = new THREE.Vector3(
                        (rng() - 0.5) * 0.08 * scale,
                        (rng() - 0.4) * 0.11 * scale,
                        (rng() - 0.5) * 0.08 * scale
                    );
                    const c = colPollenGold.clone().lerp(colPollenWhite, rng() * 0.72);
                    pushParticle({
                        pos: tipWorld.clone().add(jitter),
                        r: c.r,
                        g: c.g,
                        b: c.b,
                        size: (2.2 + rng() * 1.4) * scale,
                        pivot: headPos,
                        axis: defaultAxis,
                        maxOpen: 0,
                        delay: delay + 0.25,
                        kind: 2,
                        sway: swayBase * 0.88,
                    });
                }
            }
        }

        // Smooth 3D Curved Bundled Green Stem + Emerald-Mint Rim Glitter
        const stemDirDown = new THREE.Vector3(0, -1, 0).applyQuaternion(headQuat);
        const midControl = headPos.clone().lerp(gatherPoint, 0.48).addScaledVector(stemDirDown, 0.3);
        const endPoint = new THREE.Vector3(
            gatherPoint.x + stemEndOffset.x,
            -3.0 + (rng() - 0.5) * 0.12,
            gatherPoint.z + stemEndOffset.z
        );
        const stemCurve = new THREE.CatmullRomCurve3([
            headPos.clone(),
            midControl,
            gatherPoint.clone().addScaledVector(stemEndOffset, 0.3),
            endPoint,
        ]);

        appendTubeMesh({
            curve: stemCurve,
            tubularSegs: 14,
            radialSegs: 6,
            radiusStart: 0.042 * Math.max(0.85, scale),
            radiusEnd: 0.036 * Math.max(0.85, scale),
            partType: 1.0,
            shadeVar: 0.35,
            evalSway: (t) => Math.max(0.03, (1.0 - t) * swayBase * 0.8),
        });

        // Abundant emerald-mint glitter tracing the smooth stem
        for (let i = 0; i < 260; i++) {
            const t = i / 259;
            const pt = stemCurve.getPoint(t);
            const ang = rng() * Math.PI * 2;
            const r = (0.055 + rng() * 0.025) * Math.max(0.85, scale);
            pt.x += Math.cos(ang) * r;
            pt.z += Math.sin(ang) * r;
            const c = colLeafMid.clone().lerp(colLeafEdge, 0.45 + rng() * 0.55);
            if (rng() > 0.78) c.lerp(colRimWhite, 0.6);
            pushParticle({
                pos: pt,
                r: c.r,
                g: c.g,
                b: c.b,
                size: 2.0 + rng() * 1.3,
                pivot: zeroPivot,
                axis: defaultAxis,
                maxOpen: 0,
                delay: delay * 0.45,
                kind: 3,
                sway: Math.max(0.03, (1.0 - t) * swayBase * 0.8),
            });
        }
    }

    /**
     * Build one Hybrid 3D Tulip Spear Leaf:
     * Smooth Velvety Emerald Curved Blade + Mint-Green Luminous Edge Glitter
     */
    function addHybridTulipLeaf({ angleAround, archOut, length, width, yStart, tiltOut }) {
        const rotY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angleAround);

        function evalLeafWorld(uSigned, v) {
            const halfW = width * Math.pow(Math.sin(Math.pow(v, 0.76) * Math.PI), 0.75);
            const x = uSigned * halfW;
            const y = v * length;
            const zArch = Math.pow(v, 1.65) * archOut + v * tiltOut;
            const vFold = -Math.abs(uSigned) * 0.1 * Math.sin(v * Math.PI);
            const p = new THREE.Vector3(x, y, zArch + vFold);
            p.applyQuaternion(rotY);
            p.y += yStart;
            p.x += Math.sin(angleAround) * 0.18;
            p.z += Math.cos(angleAround) * 0.18;
            return p;
        }

        // Smooth 3D curved emerald blade
        appendParametricMesh({
            segU: 6,
            segV: 12,
            evalPointWorld: (u01, v) => evalLeafWorld(u01 * 2 - 1, v),
            pivot: zeroPivot,
            axis: defaultAxis,
            maxOpen: 0,
            delay: 0.15,
            partType: 1.0,
            shadeVar: 0.75,
            evalSway: (_u, v) => Math.pow(v, 1.35) * 0.85,
        });

        // Abundant sparkling mint-emerald leaf outline, midrib & shimmer glitter
        for (let i = 0; i < 360; i++) {
            const role = i / 360;
            let uSigned;
            let v = rng();
            if (role < 0.58) {
                uSigned = (rng() > 0.5 ? 1 : -1) * (0.9 + rng() * 0.1);
            } else if (role < 0.76) {
                uSigned = (rng() - 0.5) * 0.09;
            } else {
                uSigned = rng() * 2 - 1;
            }
            const p = evalLeafWorld(uSigned, v);
            p.x += (rng() - 0.5) * 0.03;
            p.z += (rng() - 0.5) * 0.03;
            const c = colLeafMid.clone().lerp(colLeafEdge, role < 0.58 ? 0.68 + rng() * 0.32 : 0.35 + v * 0.5);
            if (rng() > 0.74) c.lerp(colRimWhite, 0.55);
            pushParticle({
                pos: p,
                r: c.r,
                g: c.g,
                b: c.b,
                size: role < 0.58 ? 2.25 + rng() * 1.3 : 1.85 + rng() * 1.1,
                pivot: zeroPivot,
                axis: defaultAxis,
                maxOpen: 0,
                delay: 0.15 + v * 0.3,
                kind: 3,
                sway: Math.pow(v, 1.35) * 0.85,
            });
        }
    }

    /**
     * Smooth 3D Satin Silk Ribbon + Symmetrical Front/Back Tails with Sparkling Edges
     */
    function addHybridRibbon() {
        // 3 smooth 3D satin wrap coils around the gather tie point
        for (let cIdx = 0; cIdx < 3; cIdx++) {
            const yBase = gatherPoint.y - 0.09 + cIdx * 0.09;
            const pts = [];
            for (let k = 0; k <= 24; k++) {
                const ang = (k / 24) * Math.PI * 2;
                pts.push(new THREE.Vector3(Math.cos(ang) * 0.25, yBase + Math.sin(ang * 2) * 0.012, Math.sin(ang) * 0.25));
            }
            const coilCurve = new THREE.CatmullRomCurve3(pts, true);
            appendTubeMesh({
                curve: coilCurve,
                tubularSegs: 28,
                radialSegs: 6,
                radiusStart: 0.032,
                radiusEnd: 0.032,
                partType: 2.0,
                shadeVar: 0.8,
                evalSway: () => 0.04,
            });
        }

        // Sparkling particles along the silk ribbon wrap
        for (let i = 0; i < 240; i++) {
            const ang = rng() * Math.PI * 2;
            const y = gatherPoint.y - 0.12 + rng() * 0.24;
            const p = new THREE.Vector3(Math.cos(ang) * 0.275, y, Math.sin(ang) * 0.275);
            const c = colBlushGlow.clone().lerp(colRimWhite, 0.45 + rng() * 0.55);
            pushParticle({
                pos: p,
                r: c.r,
                g: c.g,
                b: c.b,
                size: 1.9 + rng() * 1.1,
                pivot: zeroPivot,
                axis: defaultAxis,
                maxOpen: 0,
                delay: 0.1,
                kind: 1,
                sway: 0.04,
            });
        }

        // Symmetrical satin ribbon tails on BOTH front (+Z) and back (-Z)
        for (let zSide = -1; zSide <= 1; zSide += 2) {
            for (let side = -1; side <= 1; side += 2) {
                const tailCurve = new THREE.CatmullRomCurve3([
                    new THREE.Vector3(side * 0.12, gatherPoint.y - 0.03, zSide * 0.24),
                    new THREE.Vector3(side * 0.34, gatherPoint.y - 0.45, zSide * 0.3),
                    new THREE.Vector3(side * 0.52, gatherPoint.y - 0.96, zSide * 0.22),
                ]);
                appendTubeMesh({
                    curve: tailCurve,
                    tubularSegs: 12,
                    radialSegs: 5,
                    radiusStart: 0.028,
                    radiusEnd: 0.02,
                    partType: 2.0,
                    shadeVar: 0.65,
                    evalSway: (t) => 0.08 + t * 0.48,
                });

                for (let i = 0; i < 55; i++) {
                    const t = i / 54;
                    const pt = tailCurve.getPoint(t);
                    pt.x += (rng() - 0.5) * 0.04;
                    pt.z += (rng() - 0.5) * 0.04;
                    const c = colBlushGlow.clone().lerp(colRimWhite, 0.5 + rng() * 0.5);
                    pushParticle({
                        pos: pt,
                        r: c.r,
                        g: c.g,
                        b: c.b,
                        size: 1.8 + rng() * 1.0,
                        pivot: zeroPivot,
                        axis: defaultAxis,
                        maxOpen: 0,
                        delay: 0.15,
                        kind: 1,
                        sway: 0.08 + t * 0.48,
                    });
                }
            }
        }
    }

    /* ----------------------------------------------------------------------
       True 360° Symmetrical Dome Bouquet (20 Tulips & Buds + 16 Spear Leaves)
       ---------------------------------------------------------------------- */
    const bouquetLayout = [];

    // Ring 0: Crown Hero Centerpiece
    bouquetLayout.push({
        headPos: new THREE.Vector3(0.0, 2.2, 0.0),
        azimuth: 0.0,
        radialTilt: 0.02,
        localSpin: 0.25,
        scale: 1.12,
        isBud: false,
        delay: 0.0,
        stemEndOffset: new THREE.Vector3(0.0, 0.0, 0.0),
    });

    // Ring 1: 5 Evenly Spaced Upper Crown Tulips (72° apart)
    for (let i = 0; i < 5; i++) {
        const az = (i / 5) * Math.PI * 2 + 0.18;
        const r = 1.04;
        const y = 1.7 + (i % 2 === 0 ? 0.05 : -0.04);
        bouquetLayout.push({
            headPos: new THREE.Vector3(Math.sin(az) * r, y, Math.cos(az) * r),
            azimuth: az,
            radialTilt: 0.42,
            localSpin: az * 0.7 + 0.4,
            scale: 1.02,
            isBud: false,
            delay: 0.15 + i * 0.035,
            stemEndOffset: new THREE.Vector3(-Math.sin(az) * 0.16, 0, -Math.cos(az) * 0.16),
        });
    }

    // Ring 2: 8 Evenly Spaced Outer Showcase Tulips (45° apart, staggered)
    for (let i = 0; i < 8; i++) {
        const az = (i / 8) * Math.PI * 2 + Math.PI / 8 + 0.18;
        const r = 1.66;
        const y = 0.94 + (i % 2 === 0 ? 0.07 : -0.06);
        bouquetLayout.push({
            headPos: new THREE.Vector3(Math.sin(az) * r, y, Math.cos(az) * r),
            azimuth: az,
            radialTilt: 0.72,
            localSpin: az * 0.9 + 0.15,
            scale: 0.98,
            isBud: false,
            delay: 0.3 + i * 0.028,
            stemEndOffset: new THREE.Vector3(-Math.sin(az) * 0.24, 0, -Math.cos(az) * 0.24),
        });
    }

    // Ring 3: 6 Evenly Spaced Lower-Collar Buds (60° apart — uniform front & back)
    for (let i = 0; i < 6; i++) {
        const az = (i / 6) * Math.PI * 2 + 0.52;
        const r = 1.42;
        const y = 0.22 + (i % 2 === 0 ? 0.05 : -0.05);
        bouquetLayout.push({
            headPos: new THREE.Vector3(Math.sin(az) * r, y, Math.cos(az) * r),
            azimuth: az,
            radialTilt: 0.88,
            localSpin: az + 0.3,
            scale: 0.84,
            isBud: true,
            delay: 0.48 + i * 0.025,
            stemEndOffset: new THREE.Vector3(-Math.sin(az) * 0.2, 0, -Math.cos(az) * 0.2),
        });
    }

    bouquetLayout.forEach(addHybridTulip);

    // 16 Symmetrical Spear Tulip Leaves around 360°
    for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + 0.1;
        const isTallOuter = i % 2 === 0;
        addHybridTulipLeaf({
            angleAround: ang,
            archOut: isTallOuter ? 1.15 : 0.84,
            length: isTallOuter ? 2.7 : 2.1,
            width: isTallOuter ? 0.36 : 0.3,
            yStart: -2.0 + (i % 2) * 0.16,
            tiltOut: isTallOuter ? 0.52 : 0.36,
        });
    }

    addHybridRibbon();

    // Dedicated Luminous Stardust Envelope wrapping tightly around the entire 3D bouquet!
    for (let i = 0; i < 2800; i++) {
        const isDome = rng() < 0.72;
        const p = new THREE.Vector3();
        let c = new THREE.Color();
        let sway = 0.75;

        if (isDome) {
            // Envelops the floral dome in shimmering pink & snowy-white diamond stardust
            const theta = rng() * Math.PI * 2;
            const phi = Math.acos(1 - rng() * 1.32); // upper dome & sides
            const rad = 1.65 + Math.pow(rng(), 0.6) * 1.45;
            p.set(
                Math.sin(phi) * Math.cos(theta) * rad,
                0.75 + Math.cos(phi) * (rad * 0.86),
                Math.sin(phi) * Math.sin(theta) * rad
            );
            c.copy(rng() > 0.42 ? colBlushGlow : colHotPink).lerp(colRimWhite, 0.45 + rng() * 0.55);
            sway = 0.65 + rng() * 0.35;
        } else {
            // Wraps around the foliage collar, stems & silk ribbon
            const theta = rng() * Math.PI * 2;
            const yFrac = rng();
            const y = -2.95 + yFrac * 3.1;
            const rad = 0.36 + Math.pow(yFrac, 1.1) * 1.45 + rng() * 0.45;
            p.set(Math.cos(theta) * rad, y, Math.sin(theta) * rad);
            c.copy(rng() > 0.45 ? colLeafEdge : colBlushGlow).lerp(colRimWhite, 0.4 + rng() * 0.6);
            sway = 0.25 + yFrac * 0.55;
        }

        pushParticle({
            pos: p,
            r: c.r,
            g: c.g,
            b: c.b,
            size: 1.8 + rng() * 2.1,
            pivot: zeroPivot,
            axis: defaultAxis,
            maxOpen: 0,
            delay: rng() * 0.45,
            kind: 4,
            sway,
        });
    }

    const meshGeo = new THREE.BufferGeometry();
    meshGeo.setAttribute("position", new THREE.Float32BufferAttribute(mPos, 3));
    meshGeo.setAttribute("normal", new THREE.Float32BufferAttribute(mNorm, 3));
    meshGeo.setAttribute("uv", new THREE.Float32BufferAttribute(mUv, 2));
    meshGeo.setAttribute("aBloomPivot", new THREE.Float32BufferAttribute(mPivot, 3));
    meshGeo.setAttribute("aBloomAxis", new THREE.Float32BufferAttribute(mAxis, 3));
    meshGeo.setAttribute("aBloomData", new THREE.Float32BufferAttribute(mBloom, 4));
    meshGeo.setAttribute("aSwayWeight", new THREE.Float32BufferAttribute(mSway, 1));
    meshGeo.setIndex(mIndices);

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.Float32BufferAttribute(pPos, 3));
    particleGeo.setAttribute("aScatterPos", new THREE.Float32BufferAttribute(pScatter, 3));
    particleGeo.setAttribute("aColor", new THREE.Float32BufferAttribute(pCol, 3));
    particleGeo.setAttribute("aSize", new THREE.Float32BufferAttribute(pSize, 1));
    particleGeo.setAttribute("aBloomPivot", new THREE.Float32BufferAttribute(pPivot, 3));
    particleGeo.setAttribute("aBloomAxis", new THREE.Float32BufferAttribute(pAxis, 3));
    particleGeo.setAttribute("aBloomData", new THREE.Float32BufferAttribute(pBloom, 4));
    particleGeo.setAttribute("aSwayWeight", new THREE.Float32BufferAttribute(pSway, 1));

    return { meshGeo, particleGeo };
}

/* ==========================================================================
   Cosmic Starfield & Floating Pink Bokeh Orbs (Stage-4 Atmosphere)
   ========================================================================== */
function buildCosmicBokehGeometry() {
    const rng = createRng(9931);
    const count = 340;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count * 3); // x: phase, y: speed, z: isBokehOrb

    const palette = [
        new THREE.Color(0xffffff),
        new THREE.Color(0xffb8de),
        new THREE.Color(0xf062ad),
        new THREE.Color(0xc878e6),
    ];

    for (let i = 0; i < count; i++) {
        const isBokeh = i < 42;
        pos[i * 3] = (rng() - 0.5) * 16.0;
        pos[i * 3 + 1] = (rng() - 0.5) * 11.5;
        pos[i * 3 + 2] = isBokeh ? -2.0 - rng() * 5.0 : -1.5 - rng() * 8.0;

        const c = palette[Math.floor(rng() * palette.length)];
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;

        size[i] = isBokeh ? 14.0 + rng() * 24.0 : 1.4 + rng() * 3.0;
        seed[i * 3] = rng() * Math.PI * 2;
        seed[i * 3 + 1] = isBokeh ? 0.2 + rng() * 0.45 : 0.6 + rng() * 1.3;
        seed[i * 3 + 2] = isBokeh ? 1.0 : 0.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
    return geo;
}

/* ==========================================================================
   Graceful Shooting Stars Controller (matching 00:11 & 00:19 of video)
   ========================================================================== */
class ShootingStarField {
    constructor(scene) {
        this.stars = [];
        for (let i = 0; i < 3; i++) {
            const geo = new THREE.BufferGeometry();
            const positions = new Float32Array(6);
            const colors = new Float32Array([1.0, 0.96, 1.0, 0.45, 0.18, 0.38]);
            geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
            geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

            const mat = new THREE.LineBasicMaterial({
                vertexColors: true,
                transparent: true,
                opacity: 0,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            });
            const line = new THREE.Line(geo, mat);
            scene.add(line);

            this.stars.push({
                line,
                geo,
                mat,
                active: false,
                cooldown: 1.5 + i * 3.2,
                age: 0,
                duration: 1.1,
                start: new THREE.Vector3(),
                dir: new THREE.Vector3(),
                speed: 7.5,
                tailLen: 1.4,
            });
        }
    }

    spawn(s) {
        s.active = true;
        s.age = 0;
        s.duration = 0.85 + Math.random() * 0.55;
        const fromLeft = Math.random() > 0.45;
        s.start.set(
            fromLeft ? -7.5 + Math.random() * 5.0 : 2.5 + Math.random() * 5.0,
            2.2 + Math.random() * 3.4,
            -3.0 - Math.random() * 3.5
        );
        s.dir.set(fromLeft ? 0.92 : -0.92, -0.38 - Math.random() * 0.16, 0).normalize();
        s.speed = 7.5 + Math.random() * 4.5;
        s.tailLen = 1.1 + Math.random() * 0.9;
    }

    update(dt, reduced) {
        for (let i = 0; i < this.stars.length; i++) {
            const s = this.stars[i];
            if (reduced) {
                s.mat.opacity = 0;
                continue;
            }
            if (!s.active) {
                s.cooldown -= dt;
                if (s.cooldown <= 0) this.spawn(s);
                continue;
            }
            s.age += dt;
            const prog = s.age / s.duration;
            if (prog >= 1.0) {
                s.active = false;
                s.mat.opacity = 0;
                s.cooldown = 3.5 + Math.random() * 5.5;
                continue;
            }

            const headDist = s.age * s.speed;
            const tailDist = Math.max(0, headDist - s.tailLen);
            const arr = s.geo.attributes.position.array;
            arr[0] = s.start.x + s.dir.x * headDist;
            arr[1] = s.start.y + s.dir.y * headDist;
            arr[2] = s.start.z;
            arr[3] = s.start.x + s.dir.x * tailDist;
            arr[4] = s.start.y + s.dir.y * tailDist;
            arr[5] = s.start.z;
            s.geo.attributes.position.needsUpdate = true;
            s.mat.opacity = Math.sin(prog * Math.PI) * 0.72;
        }
    }
}

/* ==========================================================================
   Romantic Web Audio Piano-Style Arpeggio Engine (0 external dependencies)
   ========================================================================== */
class RomanticPianoAudio {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.playing = false;
        this.timer = null;
        this.step = 0;
        this.notes = [
            277.18, 349.23, 415.30, 523.25, 622.25, 523.25, 415.30, 349.23,
            261.63, 329.63, 415.30, 493.88, 622.25, 493.88, 415.30, 329.63,
            233.08, 277.18, 349.23, 415.30, 554.37, 415.30, 349.23, 277.18,
            185.00, 277.18, 349.23, 466.16, 554.37, 466.16, 349.23, 277.18,
        ];
    }

    ensure() {
        if (!this.ctx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return false;
            this.ctx = new Ctx();
            this.master = this.ctx.createGain();
            this.master.gain.value = 0.0001;
            this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === "suspended") this.ctx.resume();
        return true;
    }

    playTone(freq, dur = 2.8, vol = 0.056) {
        if (!this.ctx || !this.master) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const over = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        const oGain = this.ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        over.type = "triangle";
        over.frequency.setValueAtTime(freq * 2, now);
        oGain.gain.setValueAtTime(0.14, now);

        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1750, now);
        filter.frequency.exponentialRampToValueAtTime(480, now + dur);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(filter);
        over.connect(oGain);
        oGain.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);

        osc.start(now);
        over.start(now);
        osc.stop(now + dur + 0.05);
        over.stop(now + dur + 0.05);
    }

    toggle() {
        if (this.playing) {
            this.pause();
            return false;
        }
        this.start();
        return true;
    }

    start() {
        if (!this.ensure()) return;
        this.playing = true;
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(Math.max(this.master.gain.value, 0.0001), now);
        this.master.gain.linearRampToValueAtTime(0.9, now + 0.7);

        const tick = () => {
            if (!this.playing) return;
            const f = this.notes[this.step % this.notes.length];
            this.playTone(f, 2.9, 0.056);
            if (this.step % 8 === 0) this.playTone(f * 0.5, 4.2, 0.05);
            this.step += 1;
            this.timer = window.setTimeout(tick, 590);
        };
        tick();
    }

    pause() {
        this.playing = false;
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        if (this.ctx && this.master) {
            const now = this.ctx.currentTime;
            this.master.gain.cancelScheduledValues(now);
            this.master.gain.linearRampToValueAtTime(0.0001, now + 0.4);
        }
    }
}

/* ==========================================================================
   Main Application Bootstrap
   ========================================================================== */
function init() {
    const canvas = document.getElementById("bouquet-canvas");
    const fallback = document.getElementById("webgl-fallback");
    const srStatus = document.getElementById("sr-status");
    const btnReplay = document.getElementById("btn-replay");
    const btnBloom = document.getElementById("btn-bloom");
    const btnMusic = document.getElementById("btn-music");

    const announce = (msg) => {
        if (!srStatus) return;
        srStatus.textContent = "";
        window.setTimeout(() => {
            srStatus.textContent = msg;
        }, 30);
    };

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            powerPreference: "high-performance",
        });
    } catch {
        if (fallback) fallback.hidden = false;
        return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
        38,
        window.innerWidth / window.innerHeight,
        0.1,
        60
    );
    let camDistance = 9.0;
    let targetCamDistance = 9.0;
    camera.position.set(0, 0.55, camDistance);

    // Position the bouquet slightly above vertical center to leave graceful room for "ONLY FOR YOU / My Love"
    const bouquetGroup = new THREE.Group();
    bouquetGroup.position.set(0, 0.56, 0);
    scene.add(bouquetGroup);

    const { meshGeo, particleGeo } = buildHybridTulipBouquet();

    const sharedUniforms = {
        uTime: { value: 0 },
        uAssemble: { value: prefersReducedMotion() ? 1.0 : 0.0 },
        uCoreReveal: { value: prefersReducedMotion() ? 1.0 : 0.0 },
        uBloom: { value: prefersReducedMotion() ? 0.78 : 0.0 },
        uDpr: { value: dpr },
        uReducedMotion: { value: prefersReducedMotion() ? 1.0 : 0.0 },
    };

    /* ----------------------------------------------------------------------
       Layer A: Real Smooth Velvety 3D Tulip Bouquet Mesh (Inside)
       ---------------------------------------------------------------------- */
    const velvetMeshMat = new THREE.ShaderMaterial({
        uniforms: sharedUniforms,
        vertexShader: /* glsl */ `
            attribute vec3 aBloomPivot;
            attribute vec3 aBloomAxis;
            attribute vec4 aBloomData; // x: maxOpen, y: delay, z: partType, w: shadeVar
            attribute float aSwayWeight;

            uniform float uTime;
            uniform float uBloom;
            uniform float uCoreReveal;
            uniform float uReducedMotion;

            varying vec2 vUv;
            varying vec3 vWorldPos;
            varying vec3 vWorldNormal;
            varying float vPartType;
            varying float vShadeVar;
            varying float vReveal;

            vec3 rotateAxis(vec3 v, vec3 axis, float angle) {
                float c = cos(angle);
                float s = sin(angle);
                return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
            }

            void main() {
                vUv = uv;
                vPartType = aBloomData.z;
                vShadeVar = aBloomData.w;

                float maxOpen = aBloomData.x;
                float delay = aBloomData.y;

                vec3 pos = position;
                vec3 norm = normal;

                // 1. Synchronized 3D Rodrigues Petal Bloom (matches outer particle shell 100%)
                if (maxOpen > 0.001) {
                    float localBloom = clamp((uBloom - delay * 0.32) / 0.72, 0.0, 1.25);
                    float bloomEase = localBloom <= 1.0
                        ? 1.0 - pow(1.0 - localBloom, 3.0)
                        : 1.0 + (localBloom - 1.0) * 0.85;
                    float breath = sin(uTime * 1.15 + aBloomPivot.x * 1.5 + aBloomPivot.z * 1.1) * 0.024 * (1.0 - uReducedMotion);
                    float openAngle = (bloomEase + breath) * maxOpen;

                    vec3 axisN = normalize(aBloomAxis);
                    pos = aBloomPivot + rotateAxis(pos - aBloomPivot, axisN, openAngle);
                    norm = normalize(rotateAxis(norm, axisN, openAngle));
                }

                // 2. Synchronized Organic Breeze Sway
                float t = uTime * (1.0 - uReducedMotion);
                float swayX = (sin(t * 1.05 + pos.x * 0.7 + pos.y * 0.4) * 0.062
                             + cos(t * 1.85 + pos.z * 0.9) * 0.02) * aSwayWeight;
                float swayZ = cos(t * 0.92 + pos.x * 0.6) * 0.036 * aSwayWeight;
                pos.x += swayX;
                pos.z += swayZ;

                // Smoothly scale/materialize inside the converging particle cloud
                float reveal = smoothstep(0.0, 1.0, uCoreReveal);
                vReveal = reveal;
                pos *= mix(0.92, 1.0, reveal);

                vec4 worldPos = modelMatrix * vec4(pos, 1.0);
                vWorldPos = worldPos.xyz;
                vWorldNormal = normalize(mat3(modelMatrix) * norm);

                gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
        `,
        fragmentShader: /* glsl */ `
            precision highp float;

            uniform float uTime;
            uniform float uBloom;

            varying vec2 vUv;
            varying vec3 vWorldPos;
            varying vec3 vWorldNormal;
            varying float vPartType;
            varying float vShadeVar;
            varying float vReveal;

            void main() {
                if (vReveal < 0.01) discard;

                vec3 N = normalize(vWorldNormal);
                if (!gl_FrontFacing) N = -N;
                vec3 V = normalize(cameraPosition - vWorldPos);

                // Dramatic romantic key light + warm top rim + subtle under-bounce
                vec3 keyDir = normalize(vec3(0.45, 0.78, 0.65));
                vec3 rimDir = normalize(vec3(-0.55, 0.65, -0.52));

                float diffKey = max(0.0, (dot(N, keyDir) + 0.35) / 1.35);
                float diffRim = max(0.0, (dot(N, rimDir) + 0.25) / 1.25);
                float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

                vec3 color = vec3(0.0);

                if (vPartType < 0.5) {
                    // --- VELVET TULIP PETALS (matching Stage-4 rich ruby-magenta velvet core) ---
                    float v = vUv.y;
                    float edgeU = abs(vUv.x * 2.0 - 1.0);
                    // Delicate longitudinal silk petal veins
                    float veins = 0.5 + 0.5 * sin(vUv.x * 44.0 + sin(v * 3.0) * 0.4);
                    float veinHighlight = pow(veins, 3.0) * 0.14 * smoothstep(0.08, 0.85, v);

                    vec3 deepRuby = vec3(0.32, 0.02, 0.16);
                    vec3 richMagenta = vec3(0.76, 0.07, 0.38);
                    vec3 vibrantRose = vec3(0.98, 0.28, 0.62);
                    vec3 blushLip = vec3(1.0, 0.72, 0.88);

                    vec3 baseCol = mix(deepRuby, richMagenta, smoothstep(0.0, 0.36, v));
                    baseCol = mix(baseCol, vibrantRose, smoothstep(0.32, 0.82, v));
                    baseCol = mix(baseCol, blushLip, smoothstep(0.76, 1.0, v) * 0.72);
                    // Inner petals slightly deeper velvety ruby for rich 3D contrast
                    baseCol *= mix(0.84, 1.04, vShadeVar);

                    // Wrapped velvet lighting + soft subsurface translucency near upper petal lip
                    float sss = pow(clamp(dot(V, -(rimDir + N * 0.45)), 0.0, 1.0), 2.2) * (0.35 + 0.65 * v);
                    color = baseCol * (0.36 + 0.72 * diffKey + 0.28 * diffRim);
                    color += vec3(1.0, 0.44, 0.74) * sss * 0.38;
                    color += vec3(1.0, 0.82, 0.94) * veinHighlight;

                    // Soft luminous velvet rim halo along petal silhouette & outer border
                    float borderGlow = smoothstep(0.76, 1.0, max(edgeU, pow(v, 2.2)));
                    color += vec3(1.0, 0.78, 0.92) * (fresnel * 0.52 + borderGlow * 0.28);
                } else if (vPartType < 1.5) {
                    // --- VELVET EMERALD STEMS & SPEAR LEAVES ---
                    float v = vUv.y;
                    float midrib = exp(-pow((vUv.x - 0.5) * 14.0, 2.0)) * vShadeVar;
                    vec3 darkJade = vec3(0.04, 0.20, 0.10);
                    vec3 midEmerald = vec3(0.11, 0.48, 0.24);
                    vec3 mintRim = vec3(0.54, 0.96, 0.68);

                    vec3 leafCol = mix(darkJade, midEmerald, smoothstep(0.0, 0.85, v));
                    color = leafCol * (0.42 + 0.7 * diffKey + 0.25 * diffRim);
                    color += mintRim * (fresnel * 0.42 + midrib * 0.22);
                } else if (vPartType < 2.5) {
                    // --- SILK SATIN RIBBON ---
                    vec3 silkDeep = vec3(0.68, 0.14, 0.44);
                    vec3 silkLight = vec3(1.0, 0.74, 0.88);
                    color = mix(silkDeep, silkLight, 0.25 + 0.55 * diffKey + fresnel * 0.55);
                } else {
                    // --- GOLDEN STAMENS ---
                    vec3 goldCol = mix(vec3(0.88, 0.66, 0.18), vec3(1.0, 0.96, 0.72), 0.45 + 0.55 * diffKey);
                    color = goldCol * (0.85 + 0.4 * clamp(uBloom, 0.0, 1.0));
                }

                // Soft glowing edge as the velvet core materializes out of particles
                float materializeFlash = (1.0 - vReveal) * 0.65;
                color += vec3(1.0, 0.75, 0.92) * materializeFlash;

                gl_FragColor = vec4(color, vReveal * 0.96);
            }
        `,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: true,
        depthTest: true,
    });

    const velvetBouquetMesh = new THREE.Mesh(meshGeo, velvetMeshMat);
    velvetBouquetMesh.renderOrder = 1;
    velvetBouquetMesh.frustumCulled = false;
    bouquetGroup.add(velvetBouquetMesh);

    /* ----------------------------------------------------------------------
       Layer B: Sparkling Luminous Particle Shell & Peeling Stardust (Outside)
       ---------------------------------------------------------------------- */
    const particleShellMat = new THREE.ShaderMaterial({
        uniforms: sharedUniforms,
        vertexShader: /* glsl */ `
            attribute vec3 aScatterPos;
            attribute vec3 aColor;
            attribute float aSize;
            attribute vec3 aBloomPivot;
            attribute vec3 aBloomAxis;
            attribute vec4 aBloomData; // x: maxOpen, y: delay, z: kind, w: rand
            attribute float aSwayWeight;

            uniform float uTime;
            uniform float uAssemble;
            uniform float uBloom;
            uniform float uDpr;
            uniform float uReducedMotion;

            varying vec3 vColor;
            varying float vAlpha;
            varying float vKind;

            vec3 rotateAxis(vec3 v, vec3 axis, float angle) {
                float c = cos(angle);
                float s = sin(angle);
                return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
            }

            void main() {
                float maxOpen = aBloomData.x;
                float delay = aBloomData.y;
                float kind = aBloomData.z;
                float rnd = aBloomData.w;

                vec3 assembledPos = position;

                // 1. Exact Synchronized 3D Rodrigues Petal Bloom
                if (maxOpen > 0.001) {
                    float localBloom = clamp((uBloom - delay * 0.32) / 0.72, 0.0, 1.25);
                    float bloomEase = localBloom <= 1.0
                        ? 1.0 - pow(1.0 - localBloom, 3.0)
                        : 1.0 + (localBloom - 1.0) * 0.85;
                    float breath = sin(uTime * 1.15 + aBloomPivot.x * 1.5 + aBloomPivot.z * 1.1) * 0.024 * (1.0 - uReducedMotion);
                    float openAngle = (bloomEase + breath) * maxOpen;

                    assembledPos = aBloomPivot + rotateAxis(assembledPos - aBloomPivot, normalize(aBloomAxis), openAngle);
                }

                // 2. Exact Synchronized Breeze Sway
                float t = uTime * (1.0 - uReducedMotion);
                float swayX = (sin(t * 1.05 + assembledPos.x * 0.7 + assembledPos.y * 0.4) * 0.062
                             + cos(t * 1.85 + assembledPos.z * 0.9) * 0.02) * aSwayWeight;
                float swayZ = cos(t * 0.92 + assembledPos.x * 0.6) * 0.036 * aSwayWeight;
                assembledPos.x += swayX;
                assembledPos.z += swayZ;

                // 3. Ethereal Peeling Fairy-Dust Drift wrapping & rising gently around the bouquet (kind == 4)
                float dustFade = 1.0;
                if (kind > 3.5 && uReducedMotion < 0.5) {
                    float life = fract(t * (0.16 + rnd * 0.18) + rnd * 10.0);
                    vec3 radialOut = normalize(vec3(assembledPos.x, 0.35, assembledPos.z) + vec3(0.001));
                    assembledPos += radialOut * life * 0.48
                        + vec3(sin(t * 1.6 + rnd * 20.0) * 0.12, life * 0.72, cos(t * 1.4 + rnd * 15.0) * 0.12);
                    dustFade = sin(life * 3.14159) * 0.96;
                }

                // 4. Swirling Particle Convergence Intro
                float stagger = clamp((uAssemble - rnd * 0.24) / 0.76, 0.0, 1.0);
                float ease = 1.0 - pow(1.0 - stagger, 3.0);
                float swirlAngle = (1.0 - ease) * (2.6 + rnd * 2.2);
                vec3 startPos = rotateAxis(aScatterPos, vec3(0.0, 1.0, 0.0), swirlAngle);
                vec3 finalPos = mix(startPos, assembledPos, ease);

                float twinkle = 0.78 + 0.52 * sin(t * (2.4 + rnd * 3.4) + rnd * 45.0);
                vKind = kind;
                vColor = aColor * twinkle * 1.15;

                float baseAlpha = kind > 0.5 && kind < 1.5 ? 1.0 : (kind > 1.5 && kind < 2.5 ? 1.0 : 0.88);
                vAlpha = baseAlpha * dustFade * smoothstep(0.0, 0.2, uAssemble + 0.14);

                vec4 mvPos = modelViewMatrix * vec4(finalPos, 1.0);
                gl_Position = projectionMatrix * mvPos;

                float scatterBoost = mix(1.4, 1.0, ease);
                gl_PointSize = clamp(aSize * scatterBoost * uDpr * (11.2 / max(2.2, -mvPos.z)), 1.7, 15.0);
            }
        `,
        fragmentShader: /* glsl */ `
            precision mediump float;

            varying vec3 vColor;
            varying float vAlpha;
            varying float vKind;

            void main() {
                vec2 p = gl_PointCoord * 2.0 - 1.0;
                float r2 = dot(p, p);
                if (r2 > 1.0) discard;

                float r = sqrt(r2);
                // Crisp glittering diamond-like sparkle core + soft luminous halo
                float glow = pow(1.0 - r, 1.85);
                float core = smoothstep(0.42, 0.0, r) * 0.65;
                vec3 col = vColor + vec3(core * (vKind > 0.5 && vKind < 1.5 ? 0.55 : 0.28));
                gl_FragColor = vec4(col, vAlpha * (glow + core * 0.4));
            }
        `,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    const sparklingShellPoints = new THREE.Points(particleGeo, particleShellMat);
    sparklingShellPoints.renderOrder = 2;
    sparklingShellPoints.frustumCulled = false;
    bouquetGroup.add(sparklingShellPoints);

    /* ----------------------------------------------------------------------
       Layer C: Cosmic Starfield, Soft Floating Bokeh Orbs & Shooting Stars
       ---------------------------------------------------------------------- */
    const cosmicGeo = buildCosmicBokehGeometry();
    const cosmicMat = new THREE.ShaderMaterial({
        uniforms: {
            uTime: sharedUniforms.uTime,
            uDpr: sharedUniforms.uDpr,
        },
        vertexShader: /* glsl */ `
            attribute vec3 aColor;
            attribute float aSize;
            attribute vec3 aSeed; // x: phase, y: speed, z: isBokeh

            uniform float uTime;
            uniform float uDpr;

            varying vec3 vColor;
            varying float vAlpha;
            varying float vIsBokeh;

            void main() {
                vec3 pos = position;
                float t = uTime * aSeed.y;
                pos.y += mod(t * 0.14 + aSeed.x * 2.0, 11.5) - 5.75;
                pos.x += sin(t * 0.4 + aSeed.x) * 0.45;

                vColor = aColor;
                vIsBokeh = aSeed.z;
                float twinkle = 0.4 + 0.6 * (0.5 + 0.5 * sin(uTime * (1.2 + aSeed.y) + aSeed.x));
                vAlpha = aSeed.z > 0.5 ? (0.065 + 0.055 * twinkle) : (0.22 + 0.52 * twinkle);

                vec4 mv = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mv;
                gl_PointSize = clamp(aSize * uDpr * (8.5 / max(2.5, -mv.z)), 1.0, 48.0);
            }
        `,
        fragmentShader: /* glsl */ `
            precision mediump float;
            varying vec3 vColor;
            varying float vAlpha;
            varying float vIsBokeh;

            void main() {
                float r = length(gl_PointCoord * 2.0 - 1.0);
                if (r > 1.0) discard;
                float shape = vIsBokeh > 0.5
                    ? smoothstep(1.0, 0.35, r) * (0.7 + 0.3 * smoothstep(0.2, 0.72, r))
                    : pow(1.0 - r, 2.5);
                gl_FragColor = vec4(vColor, shape * vAlpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const cosmicPoints = new THREE.Points(cosmicGeo, cosmicMat);
    cosmicPoints.renderOrder = 0;
    scene.add(cosmicPoints);

    const shootingStars = new ShootingStarField(scene);
    const audio = new RomanticPianoAudio();

    /* ----------------------------------------------------------------------
       Interactive 360° Drag Orbit, Scroll Zoom, Double-Tap Zoom & Controls
       ---------------------------------------------------------------------- */
    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let userYaw = 0;
    let userPitch = 0.14;
    let velYaw = 0;
    let velPitch = 0;
    let idleTime = 10;

    let timeline = prefersReducedMotion() ? 10.0 : 0.0;
    let fullBloomMode = false;
    let bloomPulse = 0.0;
    let zoomedIn = false;

    canvas.addEventListener("pointerdown", (e) => {
        isDragging = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        idleTime = 0;
        canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
        if (!isDragging) return;
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        velYaw = dx * 0.0055;
        velPitch = dy * 0.0035;
        userYaw += velYaw;
        userPitch = Math.max(-0.55, Math.min(0.68, userPitch + velPitch));
        idleTime = 0;
    });

    const endDrag = () => {
        isDragging = false;
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    canvas.addEventListener(
        "wheel",
        (e) => {
            e.preventDefault();
            targetCamDistance = Math.max(5.8, Math.min(13.2, targetCamDistance + e.deltaY * 0.0045));
        },
        { passive: false }
    );

    canvas.addEventListener("dblclick", () => {
        zoomedIn = !zoomedIn;
        const aspect = window.innerWidth / Math.max(1, window.innerHeight);
        const baseD = aspect < 0.78 ? 11.2 : 8.9;
        targetCamDistance = zoomedIn ? baseD * 0.74 : baseD;
        bloomPulse = 0.35;
        announce(zoomedIn ? "Zoomed closer to the tulips." : "Reset camera zoom.");
    });

    // HUD Buttons
    btnReplay.addEventListener("click", () => {
        timeline = 0.0;
        bloomPulse = 0.0;
        sharedUniforms.uAssemble.value = 0.0;
        sharedUniforms.uCoreReveal.value = 0.0;
        sharedUniforms.uBloom.value = 0.0;
        userYaw = 0;
        userPitch = 0.14;
        velYaw = 0;
        velPitch = 0;
        idleTime = 10;
        announce("Replaying particle assembly and velvet tulip bloom.");
    });

    btnBloom.addEventListener("click", () => {
        fullBloomMode = !fullBloomMode;
        btnBloom.classList.toggle("is-active", fullBloomMode);
        btnBloom.setAttribute("aria-pressed", String(fullBloomMode));
        announce(fullBloomMode ? "Tulips opened into wide bloom." : "Tulips returned to classic goblet bloom.");
    });

    btnMusic.addEventListener("click", () => {
        const playing = audio.toggle();
        btnMusic.classList.toggle("is-active", playing);
        btnMusic.setAttribute("aria-pressed", String(playing));
        btnMusic.setAttribute("aria-label", playing ? "Mute ambient piano music" : "Play ambient piano music");
        announce(playing ? "Ambient piano music playing." : "Ambient piano music muted.");
    });

    function handleResize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const aspect = w / Math.max(1, h);
        camera.aspect = aspect;
        camera.fov = aspect < 0.78 ? 48 : 38;
        if (!isDragging && !zoomedIn) {
            targetCamDistance = aspect < 0.78 ? 11.2 : 8.9;
        }
        camera.updateProjectionMatrix();
        const curDpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer.setPixelRatio(curDpr);
        renderer.setSize(w, h);
        sharedUniforms.uDpr.value = curDpr;
    }
    window.addEventListener("resize", handleResize);
    handleResize();
    camDistance = targetCamDistance;

    /* ----------------------------------------------------------------------
       60fps Render Loop (pauses cleanly when tab hidden)
       ---------------------------------------------------------------------- */
    let rafId = null;
    let lastNow = performance.now();

    function animate(now) {
        rafId = requestAnimationFrame(animate);
        const dt = Math.min((now - lastNow) / 1000, 0.05);
        lastNow = now;

        const reduced = prefersReducedMotion();
        sharedUniforms.uReducedMotion.value = reduced ? 1.0 : 0.0;

        if (!reduced) {
            sharedUniforms.uTime.value += dt;
            timeline += dt;
        }
        const t = sharedUniforms.uTime.value;

        // 1. Swirling Particle Convergence (0.0s -> 2.45s)
        sharedUniforms.uAssemble.value = reduced ? 1.0 : Math.min(1.0, timeline / 2.45);

        // 2. Smooth Materialization of Real Velvety 3D Tulips Inside (1.35s -> 2.75s)
        sharedUniforms.uCoreReveal.value = reduced
            ? 1.0
            : Math.max(0.0, Math.min(1.0, (timeline - 1.35) / 1.4));

        // 3. Synchronized 3D Tulip Petal Bloom (1.8s -> 4.2s)
        bloomPulse = Math.max(0, bloomPulse - dt * 0.25);
        const restBloom = fullBloomMode ? 1.15 : 0.78;
        const introBloomFrac = reduced ? 1.0 : Math.max(0, Math.min(1.0, (timeline - 1.8) / 2.35));
        const desiredBloom = introBloomFrac * restBloom + bloomPulse;
        sharedUniforms.uBloom.value += (desiredBloom - sharedUniforms.uBloom.value) * Math.min(1, dt * 3.5);

        // 4. Smooth Continuous 360° Showcase Rotation + Drag Inertia
        if (!isDragging) {
            idleTime += dt;
            const autoSpin = reduced ? 0 : Math.min(1, Math.max(0, (idleTime - 1.2) / 2.0));
            userYaw += velYaw + autoSpin * dt * 0.24;
            userPitch = Math.max(-0.55, Math.min(0.68, userPitch + velPitch));
            velYaw *= Math.pow(0.92, dt * 60);
            velPitch *= Math.pow(0.92, dt * 60);
        }

        const pitchBlend = reduced ? 0 : Math.min(1, Math.max(0, (idleTime - 1.2) / 2.2));
        const autoPitch = (0.14 + Math.sin(t * 0.3) * 0.05) * pitchBlend;

        bouquetGroup.rotation.y = userYaw;
        bouquetGroup.rotation.x = userPitch * (1.0 - pitchBlend * 0.35) + autoPitch;
        bouquetGroup.position.y = 0.56 + (reduced ? 0 : Math.sin(t * 0.85) * 0.06);

        // Smooth camera zoom
        camDistance += (targetCamDistance - camDistance) * Math.min(1, dt * 6.0);
        camera.position.set(0, 0.25, camDistance);
        camera.lookAt(0, 0.22, 0);

        shootingStars.update(dt, reduced);
        renderer.render(scene, camera);
    }

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
        } else if (rafId === null) {
            lastNow = performance.now();
            rafId = requestAnimationFrame(animate);
        }
    });

    canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    });

    canvas.addEventListener("webglcontextrestored", () => {
        if (rafId === null) {
            lastNow = performance.now();
            rafId = requestAnimationFrame(animate);
        }
    });

    rafId = requestAnimationFrame(animate);
}

document.addEventListener("DOMContentLoaded", init);
