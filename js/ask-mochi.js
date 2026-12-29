/* =========================================================================
   ask-mochi.js — the Ask Mochi chat, built into [data-ask-mochi] on every page.

   Typed questions go to Mochi's AI on AWS (aws/ask-mochi.yaml), which reads this website.
   The quick questions, and everything while the AI is off, busy or over its limit, use the
   prepared answers below. If Mochi doesn't know, the question can go to the contact form.

   AI_URL is the MochiUrl from the Outputs tab in CloudFormation. It is a web address, not a
   key, and it only answers this website. If it is empty, Mochi uses the prepared answers.
   ========================================================================= */
(function () {
    'use strict';

    const AI_URL = 'https://7yaut6khvt5e4lkdubmlayy77m0zarox.lambda-url.ap-southeast-1.on.aws/';
    const TIMEOUT = 20000;
    const MAX_QUESTION = 500;      // same limit as in aws/ask-mochi.yaml
    const KEEP = 20;               // messages remembered while the visitor moves between pages
    const STORE = 'mochi-chat';

    const PAGES = {
        home: ['index.html', 'Go to Home'],
        about: ['about.html', 'See About'],
        experience: ['experience.html', 'See Experience'],
        projects: ['projects.html', 'See Projects'],
        articles: ['articles.html', 'See Articles'],
        gallery: ['gallery.html', 'Open the Gallery'],
        contact: ['#contact', 'Message Rodmina']
    };

    /* ---------- Prepared answers (keep them in line with the pages) ----------
       `chip` shows the topic as a quick question. `match` finds it in a typed question;
       the first match wins, so the more specific topics come first. */
    const TOPICS = [
        { match: /\b(r[eé]sum[eé]|cv|curriculum vitae)(?![a-zé])/i, page: 'about',
          text: 'You can open Rodmina’s resume from the Resume button at the top of the About and Experience pages.' },
        { match: /\b(certs?|certificat\w*|certified)\b/i, page: 'about',
          text: 'Rodmina is an AWS Certified Cloud Practitioner (December 2026), completed the AWS Academy courses in Cloud Foundations, Cloud Architecting and Cloud Developing, finished Cisco’s IT Support Specialist Career Path, and holds a TESDA NC II in Computer Systems Servicing.' },
        { match: /\b(contact|e-?mail|message|reach|hire|hiring|work with|job|intern(ship)?|freelance|available|collab\w*|invite|speaker|rates?|price|budget)\b/i,
          chip: 'How can I work with Rodmina?', page: 'contact',
          text: 'You can message Rodmina about jobs, internships, freelance projects, events or a problem you want solved. Pick a topic in the contact form and it goes straight to Rodmina’s inbox.' },
        { match: /\b(aws|amazon|cloud|builder group|club|lead\w*|president|community|communities|organi[sz]ation)\b/i,
          chip: 'Tell me about the AWS community', page: 'experience',
          text: 'Rodmina founded AWS Cloud Club – APC, which is now AWS Student Builder Group – APC, a community of 70 members. It took 1st place in Technical Excellence and Leadership Events Excellence from AWS Student User Group Philippines in Q2 2026.' },
        { match: /\b(articles?|writ(e|es|ing|er)|blogs?|publish\w*|tutorials dojo|kaka)\b/i, page: 'articles',
          text: 'Rodmina writes event recaps, technical write-ups and AI news for Tutorials Dojo, Kaka Computer and AWS Builder Center.' },
        { match: /\b(projects?|built|build|apps?|capy\w*|learnwithcapy|portfolio)\b/i,
          chip: 'What has Rodmina built?', page: 'projects',
          text: 'Two projects so far! The Event Tracker (2026) gives members of AWS Student Builder Group – APC a QR pass for events, and Rodmina built the whole app alone on AWS. LearnWithCapy (2023) is a gamified study app that won Best in Research; Rodmina managed the project and led the UI/UX design.' },
        { match: /\b(awards?|achievements?|won|win|prize|first place)\b/i, page: 'experience',
          text: 'Rodmina won First Place in the Whoscall x Gogolook Ambassador Program 2024, and LearnWithCapy won Best in Research at Arellano University. AWS Student Builder Group – APC, which Rodmina leads, also earned 1st place awards in 2026.' },
        { match: /\b(events?|volunteer\w*|hackathons?|gigs?|side quests?|ambassador\w*|experiences?)\b/i, page: 'experience',
          text: 'Rodmina leads a student cloud community, represents Whoscall x Gogolook and SM as an ambassador, and volunteers as a moderator, writer, QA tester and photographer at tech events.' },
        { match: /\b(skills?|stack|languages?|tools?|technolog\w*|python|javascript|code|coding|us(e|es|ing) ai|ai tools?)\b/i, page: 'about',
          text: 'Rodmina works with HTML, CSS, JavaScript, TypeScript, React, Python and SQL, plus AWS, Azure and GitHub Actions. Rodmina is also experimenting with AI and using it when coding.' },
        { match: /\b(photos?|pictures?|gallery|images?)\b/i, page: 'gallery',
          text: 'The gallery has photos from Rodmina’s first year of campus orgs, and from community days, hackathons and tech events in 2026.' },
        { match: /\b(who are you|your name|are you (an? )?(ai|bot|robot|real|human)|mochi)\b/i, page: '',
          text: 'I’m Mochi, the little cloud who lives on this website. I can tell you about Rodmina’s work, projects and communities.' },
        { match: /\b(who|yourself|about (rodmina|mina|her|him|them|you)|background|student|stud(y|ies|ying)|school|college|course|goals?|dream)\b/i,
          chip: 'Who is Rodmina?', page: 'about',
          text: 'Rodmina is an IT student and aspiring Solutions Architect who leads AWS Student Builder Group – APC, writes tech articles and volunteers at community events.' },
        { match: /^\W*(hi|hello|hey|kumusta|kamusta|good (morning|afternoon|evening))\b/i, page: '',
          text: 'Hi there! Ask me about Rodmina’s work, projects, articles or how to get in touch.' },
        { match: /\b(thanks?|thank you|salamat)\b/i, page: '', text: 'You’re welcome! I’ll be floating around if you need me.' }
    ];
    const CHIPS = ['Who is Rodmina?', 'What has Rodmina built?', 'Tell me about the AWS community', 'How can I work with Rodmina?'];
    const GREETING = 'Hi, I’m Mochi! Ask me anything about Rodmina’s work, projects and communities.';
    const UNKNOWN = 'I don’t know that one yet, but Rodmina can answer it. Want to send it as a message?';
    const LIMIT = {
        visitor: 'I’ve answered a lot of your questions today, so my cloud needs a rest! ',
        day: 'So many visitors today that I’ve run out of answers until tomorrow! '
    };

    const mount = document.querySelector('[data-ask-mochi]');
    if (!mount) return;
    const FX = window.FX;

    /* ---------- DOM helpers (text only: questions and answers are never parsed as HTML) ---------- */
    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        Object.entries(props || {}).forEach(([k, v]) => {
            if (v === undefined || v === false || v === null) return;
            if (k === 'class') node.className = v;
            else if (k === 'text') node.textContent = v;
            else node.setAttribute(k, v === true ? '' : v);
        });
        node.append(...children.filter(Boolean));
        return node;
    }
    /* Web addresses in an answer become links */
    function withLinks(text) {
        return text.split(/(https:\/\/[^\s()<>"']+[^\s()<>"'.,!?;:])/).map((part, i) => (i % 2
            ? el('a', { href: part, target: '_blank', rel: 'noopener noreferrer', text: part.replace(/^https:\/\/(www\.)?/, '').replace(/^(.{38}).+$/, '$1…') })
            : document.createTextNode(part)));
    }

    /* ---------- Layout ---------- */
    const log = el('div', { class: 'mochi-log', role: 'log', 'aria-label': 'Chat with Mochi', tabindex: '0' });
    const chips = el('div', { class: 'mochi-chips', role: 'group', 'aria-label': 'Quick questions' },
        ...CHIPS.map(text => el('button', { type: 'button', class: 'mochi-chip', text })));
    const input = el('input', { id: 'mochi-question', class: 'mochi-input', type: 'text', maxlength: MAX_QUESTION, placeholder: 'Ask about Rodmina…', autocomplete: 'off', enterkeyhint: 'send' });
    const send = el('button', { type: 'submit', class: 'mochi-send', 'aria-label': 'Send' }, el('i', { class: 'fas fa-paper-plane', 'aria-hidden': 'true' }));
    const form = el('form', { class: 'mochi-form' }, el('label', { class: 'mochi-label', for: 'mochi-question', text: 'Your question' }), input, send);
    const clear = el('button', { type: 'button', class: 'mochi-clear', text: 'Clear chat' });
    mount.append(log, chips, form, clear);

    /* ---------- Messages ---------- */
    let messages = [];
    try {
        const saved = JSON.parse(sessionStorage.getItem(STORE));
        if (Array.isArray(saved)) messages = saved.filter(m => m && typeof m.text === 'string' && (m.role === 'user' || m.role === 'assistant'));
    } catch (e) { /* private mode or old data: start fresh */ }

    const toEnd = () => { log.scrollTop = log.scrollHeight; };

    function pageLink(page, question) {
        if (!Object.hasOwn(PAGES, page)) return null;
        const [href, label] = PAGES[page];
        if (page !== 'contact' && document.documentElement.dataset.page === page) return null;   // already here
        const link = el('a', { class: 'mochi-link', href, 'data-contact-topic': page === 'contact' && 'other' }, label, el('i', { class: 'fas fa-arrow-right', 'aria-hidden': 'true' }));
        if (page === 'contact') link.addEventListener('click', (e) => { e.preventDefault(); toContact(question); });
        return link;
    }
    function bubble(m, question) {
        const mine = m.role === 'user';
        return el('div', { class: 'mochi-msg ' + (mine ? 'is-visitor' : 'is-mochi') },
            el('span', { class: 'mochi-label', text: mine ? 'You: ' : 'Mochi: ' }),
            el('p', {}, ...(mine ? [m.text] : withLinks(m.text))), !mine && pageLink(m.page, question));
    }
    function draw() {
        let question = '';
        log.replaceChildren(bubble({ role: 'assistant', text: GREETING }), ...messages.map(m => {
            if (m.role === 'user') question = m.text;
            return bubble(m, question);
        }));
        mount.classList.toggle('has-chat', messages.length > 0);
        toEnd();
    }
    function add(m, question) {
        messages.push(m);
        messages = messages.slice(-KEEP);
        try { sessionStorage.setItem(STORE, JSON.stringify(messages)); } catch (e) { /* only forgets on the next page */ }
        log.append(bubble(m, question));
        mount.classList.add('has-chat');
        toEnd();
    }

    /* Closes the chat and carries an unanswered question into the visitor form */
    function toContact(question) {
        const section = document.getElementById('contact');
        if (!section) return;
        if (FX && FX.closeChat) FX.closeChat();
        const field = section.querySelector('.contact-form [name="Message"]');
        const asked = question && !TOPICS.some(t => t.chip === question);
        if (field && asked && !field.value.trim()) field.value = question;
        const smooth = document.documentElement.classList.contains('fx-motion');
        section.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
        const name = section.querySelector('.contact-form [name="Name"]');
        if (name) name.focus({ preventScroll: true });
    }

    /* ---------- Answers ---------- */
    const prepared = (question) => {
        const topic = TOPICS.find(t => t.chip === question) || TOPICS.find(t => t.match.test(question));
        return topic ? { text: topic.text, page: topic.page } : null;
    };

    async function askAI() {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), TIMEOUT);
        try {
            const res = await fetch(AI_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: messages.slice(-7).map(({ role, text }) => ({ role, text })) }),
                signal: abort.signal
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && typeof data.answer === 'string' && data.answer) return { text: data.answer, page: data.page || '' };
            return { limit: res.status === 429 ? LIMIT[data.error] || LIMIT.day : '' };
        } catch (err) {
            return { limit: '' };
        } finally { clearTimeout(timer); }
    }

    let busy = false;
    async function ask(raw) {
        const question = raw.trim().slice(0, MAX_QUESTION);
        if (!question || busy) return;
        busy = true;
        send.disabled = true;
        add({ role: 'user', text: question });
        input.value = '';

        const isChip = TOPICS.some(t => t.chip === question);
        let answer = null, limit = '';
        if (AI_URL && !isChip) {
            const waiting = el('div', { class: 'mochi-msg is-mochi is-thinking' }, el('span', { class: 'mochi-label', text: 'Mochi is thinking' }), el('i'), el('i'), el('i'));
            log.append(waiting);
            toEnd();
            const result = await askAI();
            waiting.remove();
            if (result.text) answer = result; else limit = result.limit;
        }
        if (!answer) {
            const known = prepared(question) || { text: UNKNOWN, page: 'contact' };
            answer = { text: limit + known.text, page: known.page };
        }
        add({ role: 'assistant', text: answer.text, page: answer.page }, question);
        busy = false;
        send.disabled = false;
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
    chips.addEventListener('click', (e) => { const chip = e.target.closest('.mochi-chip'); if (chip) ask(chip.textContent); });
    clear.addEventListener('click', () => {
        if (busy) return;
        messages = [];
        try { sessionStorage.removeItem(STORE); } catch (e) { /* nothing was saved */ }
        draw();
        input.focus();
    });
    if (FX && FX.on) FX.on('chat', ({ open }) => { if (open) toEnd(); });

    draw();
})();
