/* =========================================================================
   scroll-scenes.js — scenes that are driven by the scroll position:
   1. Story (Home): stars connect into a cloud while the lines light up word by word
   2. Sideways cards (Home highlights): the cards glide across while the page is pinned
   3. Phone showcase (Projects): the phone changes screens as each step is read
   4. Drifting outline words behind section titles, and page headers that recede
   Classic deferred script. Uses FX.onScroll / FX.on only (no scroll listeners of its own).
   Every scene is an upgrade: without it the same content is laid out normally.
   ========================================================================= */
(function () {
    'use strict';

    const FX = window.FX;
    if (!FX || !FX.enabled) return;

    const doc = document;
    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const span = (p, from, to) => clamp01((p - from) / (to - from));   // progress inside a window
    const pageTop = (el) => el.getBoundingClientRect().top + window.scrollY;

    /* ---------- Shared loop: each scene eases toward its scroll target, then rests ---------- */
    const FOLLOW = 0.8;    // share of the distance left after 1/60 s; time-based, so every screen feels the same
    const REST = 0.0004;
    const scenes = [];   // { live, value, measure(), target(y), apply(value) }
    let frame = 0, last = 0;

    const schedule = () => { if (!frame) frame = requestAnimationFrame(tick); };

    function tick(now) {
        frame = 0;
        const ease = 1 - Math.pow(FOLLOW, last ? Math.min(12, (now - last) / 16.67) : 1);
        let moving = false;
        scenes.forEach(s => {
            if (!s.live) return;
            const to = s.target(FX.scroll.y);
            if (s.value === to) return;
            const next = Math.abs(to - s.value) < REST ? to : s.value + (to - s.value) * ease;
            s.value = next;
            s.apply(next);
            if (next !== to) moving = true;
        });
        last = moving ? now : 0;
        if (moving) schedule();
    }

    function measureAll() {
        scenes.forEach(s => {
            s.measure();
            if (!s.live) return;
            s.value = s.target(window.scrollY);   // no catch-up animation after a resize
            s.apply(s.value);
        });
    }

    const guard = (name, fn) => {
        try { fn(); } catch (err) { if (FX.debug) console.error('[scroll-scenes] ' + name, err); }
    };

    /* ---------- 1. Story ---------- */
    guard('story', () => {
        const section = doc.getElementById('story');
        if (!section) return;
        const title = section.querySelector('.story-title');
        const stage = section.querySelector('.story-stage');
        const lines = [...section.querySelectorAll('.story-line')];

        // Wrap each word so it can light up on its own (the text itself stays readable to screen readers)
        const counts = lines.map(line => {
            let n = 0;
            const wrap = (node) => {
                [...node.childNodes].forEach(child => {
                    if (child.nodeType !== Node.TEXT_NODE) { wrap(child); return; }
                    const parts = child.textContent.split(/(\s+)/);
                    child.replaceWith(...parts.filter(Boolean).map(part => {
                        if (!part.trim()) return ' ';
                        const word = doc.createElement('span');
                        word.className = 'story-word';
                        word.style.setProperty('--w', n++);
                        word.textContent = part;
                        return word;
                    }));
                });
            };
            wrap(line);
            return n;
        });

        // Per line: [fade in from, to], [words light from, to], [fade out from, to]. The last one stays.
        // Each line is gone before the next one appears, because they share the same spot.
        const CUES = [
            { in: [-1, -0.5], words: [0.06, 0.27], out: [0.33, 0.385] },
            { in: [0.385, 0.44], words: [0.41, 0.60], out: [0.65, 0.705] },
            { in: [0.705, 0.76], words: [0.73, 0.90], out: [2, 3] }
        ];
        let top = 0, travel = 1, lead = 0, finished = false;

        scenes.push({
            live: false, value: -1,
            measure() {
                this.live = FX.motion && innerHeight >= 480;
                section.classList.toggle('is-live', this.live);
                if (!this.live) {
                    ['--draw', '--glow'].forEach(v => section.style.removeProperty(v));
                    lines.forEach(l => { l.style.opacity = l.style.transform = ''; l.style.removeProperty('--lit'); });
                    return;
                }
                lead = stage.offsetHeight * 0.55;   // starts while the scene is still sliding in
                const intro = title ? title.offsetTop + title.offsetHeight : 0;   // the heading above the scene
                top = pageTop(section) + intro - lead;
                travel = Math.max(1, section.offsetHeight - intro - stage.offsetHeight + lead);
            },
            target: (y) => clamp01((y - top) / travel),
            apply(p) {
                section.style.setProperty('--draw', span(p, 0.04, 0.84).toFixed(4));
                section.style.setProperty('--glow', span(p, 0.8, 0.96).toFixed(3));
                lines.forEach((line, i) => {
                    const cue = CUES[i];
                    if (!cue) return;
                    const enter = span(p, ...cue.in), leave = span(p, ...cue.out);
                    line.style.opacity = (enter * (1 - leave)).toFixed(3);
                    line.style.transform = `translate3d(0, ${((1 - enter) * 34 - leave * 34).toFixed(1)}px, 0)`;
                    line.style.setProperty('--lit', (span(p, ...cue.words) * (counts[i] + 1)).toFixed(2));
                });
                if (p > 0.93 && !finished) { finished = true; FX.emit('story', { done: true }); }
            }
        });
    });

    /* ---------- 2. Sideways cards ---------- */
    guard('pan', () => {
        doc.querySelectorAll('[data-pan]').forEach(section => {
            const stage = section.querySelector('.pan-stage');
            const rail = section.querySelector('.bento-grid');
            if (!stage || !rail) return;
            let top = 0, distance = 0;

            const scene = {
                live: false, value: 0,
                measure() {
                    let live = FX.motion && FX.tier !== 'low' && innerWidth >= 1024 && innerHeight >= 640;
                    section.classList.toggle('is-pan', live);
                    distance = live ? rail.scrollWidth - stage.clientWidth : 0;
                    // Not enough cards to travel, or cards taller than the screen: keep the normal grid
                    if (live && (distance < innerWidth * 0.35 || stage.scrollHeight > stage.clientHeight + 1)) {
                        live = false;
                        section.classList.remove('is-pan');
                    }
                    this.live = live;
                    section.style.height = live ? stage.clientHeight + distance + 'px' : '';
                    if (!live) { rail.style.transform = ''; return; }
                    top = pageTop(section);
                },
                target: (y) => clamp01((y - top) / Math.max(1, distance)),
                apply(p) { rail.style.transform = `translate3d(${(-p * distance).toFixed(1)}px, 0, 0)`; }
            };
            scenes.push(scene);

            // Tabbing to a card that is off to the side scrolls the page until it is in view
            rail.addEventListener('focusin', (e) => {
                if (!scene.live || !e.target.matches(':focus-visible')) return;
                const card = e.target.closest('.bento-card');
                if (!card) return;
                stage.scrollLeft = 0;
                const centred = card.offsetLeft + card.offsetWidth / 2 - stage.clientWidth / 2;
                window.scrollTo({ top: top + Math.min(distance, Math.max(0, centred)), behavior: 'auto' });
            });
        });
    });

    /* ---------- 3. Phone showcase ---------- */
    guard('showcase', () => {
        doc.querySelectorAll('.showcase').forEach(showcase => {
            const steps = [...showcase.querySelectorAll('.showcase-step')];
            const screens = [...showcase.querySelectorAll('.showcase-screen')];
            const phone = showcase.querySelector('.showcase-phone');
            if (!steps.length || !phone) return;
            let centres = [], top = 0, height = 1, active = -1;

            const activate = (i) => {
                if (i === active) return;
                active = i;
                steps.forEach((s, k) => s.classList.toggle('is-active', k === i));
                screens.forEach((s, k) => s.classList.toggle('is-active', k === i));
            };

            scenes.push({
                live: false, value: 0,
                measure() {
                    this.live = innerWidth >= 900;       // side by side; below that each step shows its own picture
                    showcase.classList.toggle('is-live', this.live);
                    if (!this.live) { phone.style.transform = ''; return; }
                    centres = steps.map(s => pageTop(s) + s.offsetHeight / 2);
                    top = pageTop(showcase);
                    height = showcase.offsetHeight;
                    active = -1;
                },
                target: (y) => clamp01((y + innerHeight / 2 - top) / Math.max(1, height)),
                apply(p) {
                    const mid = top + p * height;
                    let best = 0;
                    centres.forEach((c, i) => { if (Math.abs(c - mid) < Math.abs(centres[best] - mid)) best = i; });
                    activate(best);
                    if (FX.motion && FX.tier !== 'low') {
                        phone.style.transform = `perspective(1200px) rotateY(${((0.5 - p) * 22).toFixed(2)}deg) rotateX(${((p - 0.5) * 6).toFixed(2)}deg)`;
                    } else phone.style.transform = '';
                }
            });
        });
    });

    /* ---------- 4. Drifting outline words, receding page headers ---------- */
    guard('ghosts', () => {
        [...doc.querySelectorAll('.section:not(.page-top):not([data-pan])')].forEach((section, i) => {
            const title = section.querySelector('.section-title');
            if (!title) return;
            const ghost = doc.createElement('span');
            ghost.className = 'ghost-title';
            ghost.setAttribute('aria-hidden', 'true');
            ghost.dataset.text = title.textContent.trim();   // drawn by CSS, so it is never read out or searched
            section.prepend(ghost);

            const dir = i % 2 ? -1 : 1;
            let top = 0;
            scenes.push({
                live: false, value: 0,
                measure() {
                    this.live = FX.motion && FX.tier !== 'low';
                    if (!this.live) { ghost.style.transform = ''; return; }
                    top = pageTop(section);
                },
                target: (y) => clamp01((y + innerHeight - top) / (innerHeight * 1.5)),
                apply(p) { ghost.style.transform = `translate3d(calc(-50% + ${((0.5 - p) * dir * 34).toFixed(2)}vw), 0, 0)`; }
            });
        });
    });

    guard('page header', () => {
        const hero = doc.querySelector('.page-hero');
        const inner = hero && hero.querySelector('.container');
        if (!inner) return;
        let height = 1;
        scenes.push({
            live: false, value: 0,
            measure() {
                this.live = FX.motion && FX.tier !== 'low';
                if (!this.live) { inner.style.transform = inner.style.opacity = ''; return; }
                height = hero.offsetHeight || 1;
            },
            target: (y) => clamp01(y / height),
            apply(p) {
                inner.style.transform = p ? `translate3d(0, ${(p * 56).toFixed(1)}px, 0) scale(${(1 - p * 0.07).toFixed(4)})` : '';
                inner.style.opacity = p ? (1 - p * 0.85).toFixed(3) : '';
            }
        });
    });

    if (!scenes.length) return;
    measureAll();
    FX.onScroll(schedule);
    FX.on('layout', measureAll);
    FX.on('motion', measureAll);
})();
