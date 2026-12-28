/* =========================================================================
   contact-form.js — the visitor form in the Contact section of every page.
   One script builds it into each [data-contact-form], so there is only one copy to edit.
   Without JavaScript the email link in the same card still works.

   Messages arrive by email through Web3Forms. No key is written here: api/form-key.js
   gives it out from the WEB3FORMS_KEY setting in Vercel.
   Without that setting (or when opened on a computer), the form opens the visitor's email app
   with the message filled in.
   ========================================================================= */
(function () {
    'use strict';

    const KEY_URL = '/api/form-key';
    const ENDPOINT = 'https://api.web3forms.com/submit';
    const INBOX = 'rodminaibe45@gmail.com';

    /* ---------- What a visitor can write about (add, remove or reword freely) ---------- */
    const TOPICS = [
        { id: 'hi', icon: 'fa-hand', label: 'Just saying hi', message: 'Your message',
          placeholder: 'Hi Rodmina!', emailOptional: true, fields: [] },
        { id: 'problem', icon: 'fa-lightbulb', label: 'A problem to solve', message: 'What problem are you facing?',
          placeholder: 'What happens today, and what would you like to happen instead? Plain words are fine.',
          fields: [
              { name: 'For', label: 'Who is it for?', options: ['Just me', 'My school or org', 'My business or team', 'Someone else'] },
              { name: 'Tried so far', label: 'What have you tried so far?' }
          ] },
        { id: 'job', icon: 'fa-briefcase', label: 'Job or internship', message: 'Tell me about the role',
          placeholder: 'What the work is like, and what you are looking for.',
          fields: [
              { name: 'Company', label: 'Company', required: true, autocomplete: 'organization' },
              { name: 'Role', label: 'Role', required: true },
              { name: 'Setup', label: 'Work setup', options: ['On-site', 'Hybrid', 'Remote'] }
          ] },
        { id: 'freelance', icon: 'fa-laptop-code', label: 'Freelance project', message: 'What do you need built?',
          placeholder: 'A website, an app, a cloud setup… and what it should do for you.',
          fields: [
              { name: 'Budget', label: 'Budget' },
              { name: 'Needed by', label: 'When do you need it?' }
          ] },
        { id: 'event', icon: 'fa-microphone', label: 'Event invite', message: 'Tell me about the event',
          placeholder: 'Who it is for, where it is, and how I can help.',
          fields: [
              { name: 'Event', label: 'Event name', required: true },
              { name: 'Date', label: 'Date', type: 'date' },
              { name: 'As', label: 'You would like me as a…', options: ['Speaker', 'Moderator', 'Volunteer', 'Writer', 'Photographer', 'Something else'] }
          ] },
        { id: 'collab', icon: 'fa-people-group', label: 'Collaboration', message: 'What do you have in mind?',
          placeholder: 'A community partnership, an article, a project to build together…',
          fields: [{ name: 'Organization', label: 'Organization', autocomplete: 'organization' }] },
        { id: 'other', icon: 'fa-envelope', label: 'Something else', message: 'Your message', placeholder: '', fields: [] }
    ];
    const MAX_MESSAGE = 3000;
    const TIMEOUT = 15000;

    const mounts = document.querySelectorAll('[data-contact-form]');
    if (!mounts.length) return;
    const emit = (name, detail) => { if (window.FX) window.FX.emit(name, detail); };

    function request(url, options) {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), TIMEOUT);
        return fetch(url, { ...options, signal: abort.signal }).finally(() => clearTimeout(timer));
    }

    /* Asked for once, when someone starts using a form; tried again on Send if the connection failed */
    let keyRequest = null;
    function getKey() {
        if (!keyRequest) {
            keyRequest = request(KEY_URL).then(res => res.ok ? res.json() : {}).then(data => data.key || '')
                .catch(() => { keyRequest = null; return ''; });
        }
        return keyRequest;
    }

    /* ---------- Small DOM helpers (text only: visitor input is never parsed as HTML) ---------- */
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
    const icon = (name) => el('i', { class: 'fas ' + name, 'aria-hidden': 'true' });

    function field(uid, spec) {
        const id = `${uid}-${spec.name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
        const common = { id, name: spec.name, required: spec.required, 'aria-describedby': id + '-error', autocomplete: spec.autocomplete };
        let input;
        if (spec.options) {
            input = el('select', common, el('option', { value: '', text: 'Choose one' }),
                ...spec.options.map(o => el('option', { value: o, text: o })));
        } else if (spec.multiline) {
            input = el('textarea', { ...common, rows: 5, maxlength: MAX_MESSAGE, placeholder: spec.placeholder });
        } else {
            input = el('input', { ...common, type: spec.type || 'text', maxlength: spec.type === 'date' ? undefined : 200, inputmode: spec.type === 'email' ? 'email' : undefined });
        }
        const label = el('label', { for: id }, el('span', { text: spec.label }), el('span', { class: 'form-optional', text: 'optional', hidden: !!spec.required }));
        return el('div', { class: 'form-field' + (spec.multiline ? ' is-wide' : '') }, label, input, el('p', { class: 'form-error', id: id + '-error' }));
    }

    function build(mount, index) {
        const uid = 'cf' + index;
        let topic = TOPICS[0];

        const form = el('form', { class: 'contact-form', novalidate: true, 'aria-label': 'Send me a message' });
        const chips = el('div', { class: 'topic-list' }, ...TOPICS.map((t, i) => {
            const input = el('input', { type: 'radio', name: 'topic', value: t.id, id: `${uid}-topic-${t.id}`, checked: i === 0 });
            return el('label', { class: 'topic', for: `${uid}-topic-${t.id}` }, input, el('span', {}, icon(t.icon), t.label));
        }));
        const picker = el('fieldset', { class: 'form-topics' }, el('legend', { text: 'What brings you here?' }), chips);

        const name = field(uid, { name: 'Name', label: 'Your name', required: true, autocomplete: 'name' });
        const email = field(uid, { name: 'Email', label: 'Your email', type: 'email', required: true, autocomplete: 'email' });
        const extras = el('div', { class: 'form-extras' });
        const message = field(uid, { name: 'Message', label: 'Your message', required: true, multiline: true });
        const trap = el('input', { type: 'checkbox', name: 'botcheck', class: 'form-trap', tabindex: '-1', 'aria-hidden': 'true', autocomplete: 'off' });

        const buttonText = el('span', { text: 'Send message' });
        const button = el('button', { type: 'submit', class: 'btn btn-primary form-send' }, buttonText, icon('fa-paper-plane'));
        const status = el('p', { class: 'form-status', role: 'status' });
        const privacy = el('p', { class: 'form-privacy', text: 'Your message goes to my inbox. I only use your details to reply.' });
        const prepare = () => getKey().then(key => {
            privacy.textContent = key ? 'Your message goes to my inbox through Web3Forms. I only use your details to reply.'
                : 'This opens your email app with the message ready to send.';
        });

        form.append(picker, el('div', { class: 'form-grid' }, name, email, extras, message), trap,
            el('div', { class: 'form-actions' }, button, privacy), status);

        const done = el('div', { class: 'form-done', tabindex: '-1', hidden: true },
            el('span', { class: 'form-done-icon' }, icon('fa-check')),
            el('h4', { text: 'Message sent. Thank you!' }), el('p', {}),
            el('button', { type: 'button', class: 'btn btn-secondary' }, 'Send another'));

        const control = (wrap) => wrap.querySelector('input, select, textarea');
        const setError = (wrap, text) => {
            wrap.querySelector('.form-error').textContent = text;
            control(wrap).setAttribute('aria-invalid', text ? 'true' : 'false');
        };
        const say = (text, bad) => { status.textContent = text; status.classList.toggle('is-bad', !!bad); };

        function setTopic(id) {
            topic = TOPICS.find(t => t.id === id) || TOPICS[0];
            form.querySelector(`#${uid}-topic-${topic.id}`).checked = true;
            const kept = {};   // keep what was typed in fields the next topic also has
            extras.querySelectorAll('input, select').forEach(i => { kept[i.name] = i.value; });
            extras.replaceChildren(...topic.fields.map(f => field(uid, f)));
            extras.querySelectorAll('input, select').forEach(i => { if (kept[i.name]) i.value = kept[i.name]; });
            extras.hidden = !topic.fields.length;
            message.querySelector('label span').textContent = topic.message;
            control(message).placeholder = topic.placeholder;
            control(email).required = !topic.emailOptional;
            email.querySelector('.form-optional').hidden = !topic.emailOptional;
            if (topic.emailOptional && !control(email).value) setError(email, '');
        }

        function problemWith(wrap) {
            const input = control(wrap), value = input.value.trim();
            if (input.required && !value) return input.name === 'Email' ? 'Add your email so I can reply.' : 'Please fill this in.';
            if (input.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'That email doesn’t look right. Example: ana@gmail.com';
            return '';
        }

        const values = () => {
            const out = {};
            [name, email, ...extras.children, message].forEach(w => {
                const i = control(w), v = i.value.trim();
                if (v) out[i.name] = v;
            });
            return out;
        };
        const subjectFor = (v) => `${topic.label} · ${v.Name} (portfolio)`;
        const mailto = () => {
            const v = values(), body = Object.entries(v).filter(([k]) => k !== 'Message').map(([k, x]) => `${k}: ${x}`).join('\n');
            return `mailto:${INBOX}?subject=${encodeURIComponent(subjectFor(v))}&body=${encodeURIComponent(`${v.Message}\n\n${body}`)}`;
        };

        async function send(key) {
            const v = values();
            const { Name, Email, Message, ...details } = v;
            try {
                const res = await request(ENDPOINT, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ access_key: key, subject: subjectFor(v), from_name: Name, name: Name, email: Email,
                        topic: topic.label, ...details, message: Message, botcheck: trap.checked || undefined })   // like a normal form: sent only when ticked
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) return '';
                return res.status === 429 ? 'Too many messages right now. Please try again in a few minutes.' : 'Something went wrong and your message wasn’t sent.';
            } catch (err) {
                return navigator.onLine === false ? 'You look offline, so your message wasn’t sent.' : 'I couldn’t reach the mail service, so your message wasn’t sent.';
            }
        }

        form.addEventListener('focusin', prepare, { once: true });
        form.addEventListener('change', (e) => { if (e.target.name === 'topic') { setTopic(e.target.value); say(''); } });
        // Clear an error as soon as it is fixed; never nag while someone is still typing
        form.addEventListener('input', (e) => {
            const wrap = e.target.closest('.form-field');
            if (wrap && wrap.querySelector('.form-error').textContent && !problemWith(wrap)) setError(wrap, '');
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (button.disabled) return;
            const wraps = [name, email, ...extras.children, message];
            wraps.forEach(w => setError(w, problemWith(w)));
            const firstBad = wraps.find(w => w.querySelector('.form-error').textContent);
            if (firstBad) { control(firstBad).focus(); say('Please check the highlighted field.', true); return; }

            button.disabled = true;
            form.setAttribute('aria-busy', 'true');
            buttonText.textContent = 'Sending…';
            say('');
            const key = await getKey();
            const failed = key ? await send(key) : '';
            button.disabled = false;
            form.removeAttribute('aria-busy');
            buttonText.textContent = 'Send message';

            if (!key) {
                location.href = mailto();
                say(`Your email app should open with the message ready. If it doesn’t, write to ${INBOX}.`);
                return;
            }

            if (failed) {
                // Nothing typed is lost, and there is another way through
                say(failed + ' Your text is still here. Try again, or ', true);
                status.append(el('a', { href: mailto(), text: 'send it by email' }), '.');
                return;
            }
            done.querySelector('p').textContent = control(email).value.trim()
                ? 'I’ll reply to ' + control(email).value.trim() + '.' : 'You didn’t leave an email, so I can’t reply, but I’ll read it.';
            form.reset();
            setTopic(TOPICS[0].id);
            form.hidden = true;
            done.hidden = false;
            done.focus({ preventScroll: true });
            emit('form', { sent: true });
        });

        done.querySelector('button').addEventListener('click', () => {
            done.hidden = true;
            form.hidden = false;
            control(name).focus();
        });

        setTopic(topic.id);
        mount.append(form, done);
        const card = mount.closest('.bento-card');
        if (card) card.classList.add('has-form');

        // Any link with data-contact-topic="problem" (etc.) opens the form on that topic
        document.addEventListener('click', (e) => {
            const link = e.target instanceof Element && e.target.closest('[data-contact-topic]');
            if (link) setTopic(link.dataset.contactTopic);
        });
    }

    mounts.forEach(build);
})();
