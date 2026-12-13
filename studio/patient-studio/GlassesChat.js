// Loaded as a WKWebView isolated-world script on iPhone and bundled with the browser frontend.
(() => {
  function install(post, native) {
    let enabled = false;
    const micPreferenceKey = native ? 'avocado.ios.chatMicrophone' : 'avocado.web.chatMicrophone';
    function preferredSource(kind) {
      if (kind === 'voice') return localStorage.getItem(micPreferenceKey) === 'glasses' ? 'glasses' : 'automatic';
      return enabled ? 'glasses' : 'phone';
    }
    let capture = null;
    let turn = null;
    const profile = () => document.querySelector('.header-profile')?.title;
    const scope = () => [location.href, profile(), document.querySelector('.chat-head h1')?.textContent,
      document.querySelector('#question')?.placeholder].join('\n');
    const question = () => document.querySelector('#compose #question');
    let active = true;
    let bubble;
    let anchor;
    let picker;
    let recorder;
    const style = document.createElement('style');
    style.textContent = `
      #app-tray .chow-chow-compose { grid-template-columns:auto minmax(0,1fr) auto; align-items:center; column-gap:3px; }
      #app-tray .chow-chow-compose #question {
        box-sizing:border-box; grid-column:2; width:100%; min-width:0; min-height:0; field-sizing:content;
        max-height:min(8rem,30dvh); padding:10px 3px; font:inherit; font-size:1rem; line-height:1.3;
        overflow-y:auto; resize:none; }
      #app-tray .chow-chow-compose .compose-tools { grid-column:3; min-height:52px; }
      .chow-chow-add { position:relative; grid-column:1; display:grid; place-items:center; }
      .chow-chow-add > button { display:grid; place-items:center; width:44px; height:44px; border:0; border-radius:50%; background:transparent;
        color:var(--ink); padding:0; }
      #chow-chow-add svg { display:block; width:22px; height:22px; }
      .chow-chow-add > button[aria-expanded=true] { background:var(--wash); }
      .chow-chow-attachments { position:absolute; z-index:5; bottom:calc(100% + 8px); left:0; min-width:176px;
        padding:5px; border:1px solid var(--field-edge); border-radius:13px; background:var(--panel);
        box-shadow:0 4px 16px #0003; }
      #app-tray .chow-chow-attachments button { display:grid; grid-template-columns:22px minmax(0,1fr); gap:12px;
        align-items:center; justify-items:start; box-sizing:border-box; width:100%; height:auto; min-height:44px;
        padding:8px 12px; color:var(--ink); font:inherit; text-align:left; background:transparent; border:0; border-radius:8px; }
      #app-tray .chow-chow-attachments svg { display:block; width:22px; height:22px; }
      #app-tray .chow-chow-attachments button span { line-height:1.25; white-space:nowrap; }
      #app-tray .chow-chow-attachments button:hover, #app-tray .chow-chow-attachments button:focus-visible { background:var(--wash); }
      #app-tray .chow-chow-attachments button[hidden], .chow-chow-add:has([data-input="attach-photo"][hidden]),
      #app-tray .chow-chow-attachments[hidden] { display:none; }
      #app-tray .chow-chow-compose:has([data-input="attach-photo"][hidden]) #question { grid-column:1 / 3; }
      #chow-chow-capture { position:fixed; z-index:100; box-sizing:border-box; width:max-content;
        max-width:calc(100vw - 24px); padding:12px 14px; border-radius:14px;
        color:var(--ink); background:var(--panel); border:1px solid var(--field-edge);
        box-shadow:0 5px 22px #0003; font:15px/1.35 -apple-system,system-ui,sans-serif; }
      #chow-chow-capture::after { content:''; position:absolute; bottom:-6px; left:var(--tip);
        width:10px; height:10px; transform:translateX(-50%) rotate(45deg);
        background:var(--panel); border-right:1px solid var(--field-edge); border-bottom:1px solid var(--field-edge); }
      #chow-chow-capture header, #chow-chow-capture footer { display:flex; align-items:center; gap:9px; }
      #chow-chow-capture header { position:static; background:transparent; padding:0; border:0; }
      #chow-chow-capture strong { flex:1; }
      #chow-chow-capture p { color:var(--dim); margin:4px 0 9px; }
      #chow-chow-capture button { font:inherit; font-weight:600; color:inherit; background:transparent;
        padding:7px 11px; border:1px solid var(--field-edge); border-radius:10px; min-height:44px; }
      #chow-chow-capture .primary { background:var(--action); color:var(--on-action); border-color:transparent; }
      #chow-chow-capture .close { margin-left:10px; min-height:32px; min-width:32px; border:0; padding:0; font-size:22px; }
      #app-tray #compose:has(.chow-chow-recording) > :is(.chow-chow-add, #question, .compose-tools, .compose-prompts) { display:none; }
      #app-tray #compose:has(.chow-chow-recording) { border-color:var(--action); border-radius:18px; }
      .chow-chow-recording { grid-column:1/-1; min-width:0; min-height:52px; width:100%; display:grid;
        grid-template-columns:44px minmax(0,1fr) 44px 44px; align-items:center; gap:2px; }
      #compose .chow-chow-recording button { display:grid; width:44px; height:44px; place-items:center;
        padding:0; color:var(--ink); background:transparent; border:0; touch-action:manipulation; }
      #compose .chow-chow-recording button svg { box-sizing:border-box; padding:7px; width:34px; height:34px;
        border:1px solid var(--field-edge); border-radius:50%; pointer-events:none; }
      #compose .chow-chow-recording [data-record=send] svg { color:var(--on-action); background:var(--action); border-color:transparent; }
      #compose .chow-chow-recording button:disabled { opacity:.45; }
      .chow-chow-meter { display:grid; justify-items:start; min-width:0; }
      .chow-chow-meter > svg { width:100%; height:22px; color:var(--action); }
      .chow-chow-meter small, #compose .chow-chow-meter button { width:auto; height:auto; font:500 12px/1.3 -apple-system,system-ui,sans-serif; color:var(--dim); max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      #compose .chow-chow-meter button { justify-self:stretch; justify-items:start; min-height:22px; }
      #compose .chow-chow-recording [hidden] { display:none; }
      #compose .chow-chow-capture-active { background:var(--wash); border-radius:50%; }
    `;
    document.head.append(style);
    const observedForm = new ResizeObserver(() => position());
    function closeAttachments(restoreFocus = false) {
      const toggle = document.getElementById('chow-chow-add');
      if (!toggle || toggle.getAttribute('aria-expanded') !== 'true') return;
      toggle.setAttribute('aria-expanded', 'false');
      document.getElementById('chow-chow-attachments').hidden = true;
      if (restoreFocus) toggle.focus({preventScroll:true});
    }
    function lineIcon(shapes) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 24 24');
      svg.setAttribute('class','ico');
      svg.setAttribute('aria-hidden','true');
      svg.innerHTML = shapes;
      return svg;
    }
    function installComposer() {
      const field = question();
      const form = field?.form;
      if (!form || form.classList.contains('chow-chow-compose')) return;
      const camera = form.querySelector('[data-input="attach-photo"]');
      const file = form.querySelector('[data-input="attach-file"]');
      if (!camera || !file) return;
      const group = document.createElement('div');
      group.className = 'chow-chow-add';
      const menu = document.createElement('div');
      menu.id = 'chow-chow-attachments';
      menu.className = 'chow-chow-attachments';
      menu.hidden = true;
      const plus = button('', '', () => {
        if (!menu.hidden) { closeAttachments(); return; }
        if (capture && capture.stage !== 'error') return;
        if (capture) reset();
        menu.hidden = false;
        plus.setAttribute('aria-expanded', 'true');
      });
      plus.id = 'chow-chow-add';
      plus.setAttribute('aria-label', 'Add attachment');
      plus.setAttribute('aria-controls', menu.id);
      plus.setAttribute('aria-expanded', 'false');
      plus.append(lineIcon('<path d="M5 12h14M12 5v14"/>'));
      const photos = button('', '', () => document.querySelector('#attach-photo')?.click());
      photos.append(lineIcon('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.4"/><path d="m4 18 5-5 3 3 4-6 5 6"/>'));
      for (const [item, label] of [[camera,'Camera'], [photos,'Photo library'], [file,'Upload file']]) {
        const title = document.createElement('span');
        title.textContent = label;
        item.append(title);
        item.setAttribute('aria-label', label);
        item.title = label;
      }
      menu.append(camera, photos, file);
      group.append(plus, menu);
      form.insertBefore(group, field);
      form.classList.add('chow-chow-compose');
      observedForm.disconnect();
      observedForm.observe(form);
    }
    window.addEventListener('pointerdown', e => {
      if (!e.target.closest('.chow-chow-add')) closeAttachments();
    }, true);
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeAttachments(true);
    });
    function position() {
      if (!bubble || !anchor?.isConnected) return;
      const rect = anchor.getBoundingClientRect();
      const center = rect.left + rect.width / 2;
      const width = bubble.offsetWidth;
      const left = Math.max(12, Math.min(document.documentElement.clientWidth - width - 12, center - width / 2));
      bubble.style.left = left + 'px';
      bubble.style.top = Math.max(4, rect.top - bubble.offsetHeight - 9) + 'px';
      bubble.style.setProperty('--tip', Math.min(width - 15, Math.max(15, center - left)) + 'px');
    }
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    function hide() {
      anchor?.classList.remove('chow-chow-capture-active');
      bubble?.remove();
      picker?.remove();
      recorder?.remove();
      recorder = null;
      bubble = anchor = picker = null;
    }
    function reset() {
      if (capture) post({action: 'cancel', id: capture.id});
      capture = null;
      turn = null;
      hide();
    }
    function button(label, css, action) {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = css;
      node.textContent = label;
      node.onclick = event => { if (event.isTrusted) action(); };
      return node;
    }
    function showRecorder(stage, message) {
      const form = question()?.form;
      if (!form) { reset(); return; }
      if (!recorder) {
        recorder = document.createElement('div');
        recorder.className = 'chow-chow-recording';
        recorder.setAttribute('role', 'group');
        recorder.setAttribute('aria-label', 'Voice recording');
        const control = (action, label, shape) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.dataset.record = action;
          item.setAttribute('aria-label', label);
          item.title = label;
          item.append(lineIcon(shape));
          return item;
        };
        const meter = document.createElement('div');
        meter.className = 'chow-chow-meter';
        meter.innerHTML = '<svg viewBox="0 0 192 24" preserveAspectRatio="none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><button type="button" data-record="source"></button><small role="status"></small>';
        recorder.append(control('cancel','Cancel recording','<path d="m6 6 12 12M18 6 6 18"/>'), meter,
          control('stop','Stop dictation','<rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" stroke="none"/>'),
          control('send','Send recording','<path d="M12 20V4m-7 7 7-7 7 7"/>'));
        form.append(recorder);
        capture.levels = Array(48).fill(0);
      }
      const listening = stage === 'listening';
      const source = recorder.querySelector('[data-record=source]');
      const canSwitch = native && enabled && listening;
      const name = capture.inputLabel || 'Microphone';
      source.hidden = !canSwitch;
      source.textContent = name + ' ⇄';
      source.setAttribute('aria-label', name + (capture.source === 'glasses' ? ', switch to Automatic' : ', switch to Meta glasses'));
      const status = recorder.querySelector('[role=status]');
      status.hidden = canSwitch;
      status.textContent = listening ? name : capture.sendWhenReady && stage === 'transcribing' ? 'Transcribing to send…' : message;
      recorder.querySelector('.chow-chow-meter > svg').style.display = listening ? '' : 'none';
      recorder.querySelector('[data-record=stop]').disabled = stage === 'transcribing';
      recorder.querySelector('[data-record=send]').disabled = !!capture.sendWhenReady || form.querySelector('.send').disabled;
      if (listening) drawLevel(0);
    }
    function drawLevel(level) {
      if (!recorder || capture?.stage !== 'listening') return;
      const values = capture.levels;
      values.shift();
      values.push(Math.min(1, Math.sqrt(Math.max(0, level)) * 1.8));
      recorder.querySelector('.chow-chow-meter path').setAttribute('d', values.map((value, i) => {
        const height = 0.5 + value * 10;
        return 'M' + (i * 4 + 2) + ' ' + (12-height) + 'v' + (2*height);
      }).join(' '));
    }
    function present(stage, message) {
      if (!capture) return;
      const {kind, source} = capture;
      capture.stage = stage;
      const voice = kind === 'voice';
      if (voice && stage !== 'error') {
        showRecorder(stage, message);
        return;
      }
      recorder?.remove();
      recorder = null;
      const mic = document.querySelector('#compose [data-a=voice]');
      anchor = voice ? mic : document.getElementById('chow-chow-add');
      if (!anchor) { reset(); return; }
      anchor.classList.add('chow-chow-capture-active');
      if (!bubble) {
        bubble = document.createElement('section');
        bubble.id = 'chow-chow-capture';
        bubble.setAttribute('aria-label', 'Capture controls');
        document.body.append(bubble);
      }
      const header = document.createElement('header');
      const title = document.createElement('strong');
      title.textContent = voice ? (capture.inputLabel || (source === 'automatic' ? 'Automatic microphone' : 'Glasses mic')) :
        (source === 'phone' ? 'iPhone camera' : 'Glasses camera');
      const close = button('×', 'close', reset);
      close.setAttribute('aria-label', 'Close capture controls');
      const iconSource = voice ? mic : document.querySelector('#compose [data-input="attach-photo"]');
      const glyph = iconSource?.querySelector('svg')?.cloneNode(true);
      if (glyph) {
        glyph.setAttribute('width', '19');
        glyph.setAttribute('height', '19');
        glyph.setAttribute('aria-hidden', 'true');
        header.append(glyph);
      }
      header.append(title, close);
      const text = document.createElement('p');
      text.setAttribute('role', 'status');
      text.textContent = message;
      const actions = document.createElement('footer');
      if (stage === 'error') actions.append(button('Try again', 'primary', () => start(kind, source)));
      if (source === 'glasses') {
        actions.append(button(voice ? 'Use Automatic' : 'Use iPhone camera', '', () => start(kind, voice ? 'automatic' : 'phone')));
      }
      bubble.replaceChildren(header, text);
      if (actions.childElementCount) bubble.append(actions);
      position();
    }
    function finishVoice() {
      if (capture?.stage !== 'listening') return;
      post({action: 'finish', id: capture.id});
      present('transcribing', native ? 'Transcribing on iPhone…' : 'Transcribing on this device…');
    }
    function start(kind, source) {
      reset();
      capture = {kind, source, scope: scope(), id: crypto.randomUUID()};
      if (kind === 'photo' && source === 'phone') {
        // Opening within the user's tap gives WebKit the gesture needed for the native camera.
        present('starting', 'Opening camera…');
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.setAttribute('capture', 'environment');
        input.hidden = true;
        document.body.append(input);
        picker = input;
        input.oncancel = reset;
        input.onchange = () => {
          if (capture?.scope !== scope() || !input.files?.length) { reset(); return; }
          const attachment = document.querySelector('#attach-photo');
          if (attachment) {
            attachment.files = input.files;
            attachment.dispatchEvent(new Event('change', {bubbles:true}));
          }
          reset();
        };
        input.click();
        return;
      }
      present('starting', kind === 'voice' ? 'Opening microphone…' : 'Taking a photo…');
      post({action: kind, id: capture.id, source});
    }
    window.glassesChat = {
      configure(value, foreground = true) {
        active = foreground;
        const changed = enabled !== value;
        enabled = value;
        if (!active) reset();
        else if (changed && capture?.stage === 'listening') showRecorder('listening', capture.inputLabel);
      },
      progress(id, stage, text) {
        if (id !== capture?.id || capture.scope !== scope()) return;
        if (stage === 'listening') capture.inputLabel = text;
        present(stage, text);
        if (stage === 'listening' && capture?.sendWhenReady) finishVoice();
      },
      level(id, value) {
        if (capture?.id === id && Number.isFinite(value)) drawLevel(value);
      },
      complete(id, kind, value, error) {
        if (!capture || id !== capture.id) return false;
        const original = capture;
        const field = question();
        if (!active || !field || original.scope !== scope()) { reset(); return false; }
        if (error || !value.trim()) {
          capture.sendWhenReady = false;
          present('error', error || 'Capture failed.');
          return false;
        }
        capture = null;
        hide();
        if (kind === 'voice') {
          const draft = [field.value.trimEnd(), value.trim()].filter(Boolean).join(' ');
          field.value = field.maxLength < 0 ? draft : draft.slice(0, field.maxLength);
          field.dispatchEvent(new Event('input', {bubbles: true}));
          const send = field.form?.querySelector('.send');
          if (original.sendWhenReady && send?.type === 'submit' && !send.disabled && original.scope === scope()) {
            field.form.requestSubmit(send);
          }
        } else if (kind === 'photo') {
          const picker = document.querySelector('#attach-photo');
          if (!picker || document.querySelector('#compose [data-input="attach-photo"]')?.hidden) return false;
          const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
          const transfer = new DataTransfer();
          transfer.items.add(new File([bytes], 'Glasses photo.jpg', {type: 'image/jpeg'}));
          picker.files = transfer.files;
          picker.dispatchEvent(new Event('change', {bubbles: true}));
        }
        return true;
      }
    };
    window.addEventListener('click', event => {
      if (!active || !event.isTrusted || bubble?.contains(event.target) || event.target === picker) return;
      const control = event.target.closest('button, a');
      if (!control) return;
      if (recorder?.contains(control)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        switch (control.dataset.record) {
          case 'cancel': reset(); break;
          case 'stop':
            if (capture.stage === 'starting') reset();
            else finishVoice();
            break;
          case 'send': control.form.requestSubmit(); break;
          case 'source': start('voice', capture.source === 'glasses' ? 'automatic' : 'glasses'); break;
        }
        return;
      }
      if (control.closest('.chow-chow-attachments')) closeAttachments(true);
      const form = control.closest('#compose');
      const kind = form && (control.dataset.a === 'voice' ? 'voice' :
        control.dataset.input === 'attach-photo' ? 'photo' : '');
      if (!kind) {
        if (!form) reset();
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (capture) {
        if (capture.stage === 'error' || capture.kind !== kind) start(kind, preferredSource(kind));
        else if (kind === 'voice') finishVoice();
        return;
      }
      start(kind, preferredSource(kind));
    }, true);
    window.addEventListener('submit', event => {
      if (event.target.id !== 'compose') return;
      if (capture?.stage === 'error') reset();
      if (capture) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (capture.kind === 'voice' && !capture.sendWhenReady && !event.target.querySelector('.send')?.disabled) {
          capture.sendWhenReady = true;
          if (capture.stage === 'listening') finishVoice();
          else if (capture.stage === 'transcribing') present('transcribing', native ? 'Transcribing on iPhone…' : 'Transcribing on this device…');
        }
        return;
      }
      if (!enabled || event.target.hasAttribute('data-gemini')) { turn = null; return; }
      turn = {q: question()?.value.trim(), profile: profile(), until: Date.now() + 180000,
        chat: document.querySelectorAll('.thread .turn').length,
        library: document.querySelectorAll('.ap-transcript .ap-turn').length,
        note: document.querySelector('.composer-note')?.textContent};
    }, true);
    // Settings is rendered again each time the user opens the sheet.
    function addGlassesSettings() {
      const appearance = document.querySelector('#sheet-body label[for="appearance"]');
      if (!appearance || document.getElementById('ios-chat-microphone')) return;
      const row = document.createElement('div');
      row.className = 'settings-person';
      row.id = 'ios-glasses-settings';
      const title = document.createElement('strong');
      title.textContent = 'Meta glasses';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'outline';
      button.textContent = 'Manage';
      button.setAttribute('aria-label', 'Manage Meta glasses');
      button.addEventListener('click', event => {
        if (event.isTrusted) post({action: 'settings'});
      });
      row.append(title, button);
      const micRow = document.createElement('div');
      micRow.className = 'settings-person';
      const label = document.createElement('label');
      label.htmlFor = 'ios-chat-microphone';
      label.textContent = 'Microphone';
      const select = document.createElement('select');
      select.id = label.htmlFor;
      select.add(new Option('Automatic', 'automatic'));
      select.add(new Option('Meta glasses', 'glasses'));
      select.value = preferredSource('voice');
      select.addEventListener('change', () => localStorage.setItem(micPreferenceKey, select.value));
      micRow.append(label, select);
      if (native) appearance.before(micRow, row);
      else appearance.before(micRow);
    }
    installComposer();
    addGlassesSettings();
    new MutationObserver(() => {
      installComposer();
      addGlassesSettings();
      if (capture && scope() !== capture.scope) reset();
      if (!enabled || !turn) return;
      if (Date.now() > turn.until || turn.profile !== profile()) { turn = null; return; }
      const clean = element => {
        if (!element) return '';
        const copy = element.cloneNode(true);
        copy.querySelectorAll('button, a.citation').forEach(node => node.remove());
        return copy.textContent.trim();
      };
      let answer = '';
      const chats = document.querySelectorAll('.thread .turn');
      const last = chats[chats.length - 1];
      const asked = last?.querySelector('.question')?.textContent.trim();
      if (last && chats.length > turn.chat && (!turn.q || asked?.endsWith(turn.q))) {
        const reply = last.querySelector('.reply');
        if (reply && !reply.querySelector('[role=status]')) {
          answer = clean(reply.querySelector('.answer-markdown')) ||
            Array.from(reply.querySelectorAll(':scope > p'), clean).join(' ');
        }
      }
      const rows = document.querySelectorAll('.ap-transcript .ap-turn');
      const agent = rows[rows.length - 1];
      if (!answer && rows.length > turn.library && agent?.dataset.who === 'agent' &&
          rows[rows.length - 2]?.dataset.who === 'user' &&
          (!turn.q || clean(rows[rows.length - 2].querySelector('p')) === turn.q)) {
        answer = clean(agent.querySelector('p'));
      }
      const note = document.querySelector('.composer-note:not([hidden])');
      if (!answer && note && note.textContent !== turn.note) answer = clean(note.querySelector('p') || note);
      if (answer) { turn = null; post({action: 'reply', text: answer}); }
    }).observe(document.body, {childList:true, subtree:true, characterData:true});
    window.addEventListener('pagehide', reset);
    post({action: 'ready'});
  }
  const handler = window.webkit?.messageHandlers?.glasses;
  const nativeOrigin = window.chowChowNativeOrigin || 'https://companion-demos.avocadolabs.org';
  if (handler && location.origin === nativeOrigin) {
    document.documentElement.dataset.avocadoNativeComposer = 'true';
    install(body => handler.postMessage(body), true);
  } else {
    window.installWebComposer = post => {
      // Installed iPhone builds through 16 already provide the entire composer in an isolated world.
      if (document.documentElement.dataset.avocadoNativeComposer ||
          Array.from(document.querySelectorAll('style')).some(style => style.textContent.includes('#chow-chow-capture::after'))) return;
      install(post, false);
    };
  }
})();
