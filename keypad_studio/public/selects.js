// Native selects remain the source of truth for the editor's existing change handlers.
// The popup lives outside cards so it cannot be clipped by their rounded corners.
export function enhanceSelects(root = document) {
  const controls = new Map();
  let opened = null, serial = 0;
  const icon = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m6 8 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const searchIcon = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" stroke="currentColor" stroke-width="1.5"/><path d="m12.5 12.5 4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const fold = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  function labelFor(select) {
    return select.getAttribute('aria-label') || [...select.labels].map(label => label.textContent.trim()).join(' ') || 'Choose an option';
  }
  function sync(control) {
    const {select, trigger, value} = control;
    const text = select.selectedOptions[0]?.textContent || 'Choose an option…';
    if (value.textContent !== text) value.textContent = text;
    const name = `${labelFor(select)}: ${text}`;
    if (trigger.getAttribute('aria-label') !== name) trigger.setAttribute('aria-label', name);
    trigger.title = text;
    trigger.disabled = select.disabled || !select.options.length;
  }
  function refresh() {
    for (const [select, control] of controls) if (!select.isConnected) {
      if (opened?.control === control) close(false);
      control.trigger.remove();
      controls.delete(select);
    }
    for (const select of root.querySelectorAll('select')) {
      if (select.multiple) continue;
      if (!controls.has(select)) {
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'select-trigger';
        trigger.id = `${select.id || `select-${++serial}`}-trigger`;
        trigger.setAttribute('aria-haspopup', 'listbox');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.innerHTML = `<span class="select-value"></span>${icon}`;
        const control = {select, trigger, value: trigger.firstElementChild};
        controls.set(select, control);
        select.hidden = true;
        select.after(trigger);
        trigger.addEventListener('click', () => opened?.control === control ? close(true) : open(control));
        trigger.addEventListener('keydown', event => {
          if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();open(control, event.key === 'ArrowUp');
          } else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
            event.preventDefault();open(control);opened.search.value = event.key;filter();
          }
        });
        select.addEventListener('change', () => sync(control));
      }
      sync(controls.get(select));
    }
    if (opened && (!opened.control.trigger.getClientRects().length || opened.control.trigger.disabled)) close(false);
  }
  function close(restoreFocus) {
    if (!opened) return;
    const {control, popup} = opened;
    opened = null;
    control.trigger.setAttribute('aria-expanded', 'false');
    control.trigger.removeAttribute('aria-controls');
    popup.remove();
    if (restoreFocus && control.trigger.isConnected) control.trigger.focus({preventScroll: true});
  }
  function position() {
    if (!opened) return;
    const {control, popup} = opened;
    const rect = control.trigger.getBoundingClientRect();
    if (!control.trigger.getClientRects().length || rect.bottom < 0 || rect.top > innerHeight) return close(false);
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    const popupWidth = Math.min(Math.max(rect.width, 280), width - 24);
    const below = top + height - rect.bottom - 12, above = rect.top - top - 12;
    const up = below < 240 && above > below;
    const room = Math.max(100, up ? above : below);
    popup.style.width = `${popupWidth}px`;
    popup.style.maxHeight = `${Math.min(360, room)}px`;
    popup.style.left = `${Math.max(left + 12, Math.min(rect.left, left + width - popupWidth - 12))}px`;
    const popupHeight = popup.getBoundingClientRect().height;
    popup.style.top = `${Math.max(top + 8, up ? rect.top - popupHeight - 6 : Math.min(rect.bottom + 6, top + height - popupHeight - 8))}px`;
  }
  function highlight(index, scroll = false) {
    if (!opened) return;
    opened.active = index;
    const options = [...opened.list.children];
    options.forEach((option, i) => option.classList.toggle('highlighted', i === index));
    if (options[index]) {
      opened.search.setAttribute('aria-activedescendant', options[index].id);
      if (scroll) options[index].scrollIntoView({block: 'nearest'});
    } else opened.search.removeAttribute('aria-activedescendant');
  }
  function choose(index) {
    if (!opened || !opened.matches[index]) return;
    const {control, matches} = opened;
    const value = matches[index].value, id = control.select.id;
    close(false);
    if (control.select.value !== value) {
      control.select.value = value;
      control.select.dispatchEvent(new Event('input', {bubbles: true}));
      control.select.dispatchEvent(new Event('change', {bubbles: true}));
    }
    // Some changes rebuild the whole editor. Restore focus to its replacement control.
    refresh();
    const next = id ? document.getElementById(id) : control.select;
    controls.get(next)?.trigger.focus({preventScroll: true});
  }
  function filter() {
    if (!opened) return;
    const {control, search, list, empty, count} = opened;
    const terms = fold(search.value.trim()).split(/\s+/).filter(Boolean);
    opened.matches = [...control.select.options].filter(option => !option.hidden && !option.disabled && !option.parentElement.disabled && terms.every(term => fold(option.textContent).includes(term)));
    list.replaceChildren();
    opened.matches.forEach((option, index) => {
      const row = document.createElement('div');
      row.id = `${list.id}-${index}`;
      row.className = 'select-option';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      const text = document.createElement('span');text.textContent = option.textContent;
      const check = document.createElement('span');check.className = 'select-check';check.setAttribute('aria-hidden', 'true');check.textContent = option.selected ? '✓' : '';
      row.append(text, check);
      row.addEventListener('pointermove', () => highlight(index));
      row.addEventListener('pointerdown', event => event.preventDefault());
      row.addEventListener('click', () => choose(index));
      list.append(row);
    });
    empty.hidden = !!opened.matches.length;
    count.textContent = `${opened.matches.length} option${opened.matches.length === 1 ? '' : 's'} available`;
    highlight(Math.max(0, opened.matches.findIndex(option => option.selected)));
    position();
  }
  function open(control, last = false) {
    if (control.trigger.disabled) return;
    close(false);
    const popup = document.createElement('div');
    popup.className = 'select-popover';
    const id = `select-options-${++serial}`;
    popup.innerHTML = `<div class="select-search-wrap">${searchIcon}<input class="select-search" type="search" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="${id}" autocomplete="off" spellcheck="false" placeholder="Filter options…"></div><div class="select-options" role="listbox" id="${id}"></div><div class="select-empty" hidden>No matches. Try another search.</div><span class="sr-only" role="status" aria-live="polite"></span>`;
    const search = popup.querySelector('input'), list = popup.querySelector('[role=listbox]');
    search.setAttribute('aria-label', `Filter ${labelFor(control.select).toLocaleLowerCase()}`);
    list.setAttribute('aria-label', labelFor(control.select));
    opened = {control, popup, search, list, empty: popup.querySelector('.select-empty'), count: popup.querySelector('[role=status]'), active: 0, matches: []};
    document.body.append(popup);
    control.trigger.setAttribute('aria-expanded', 'true');
    control.trigger.setAttribute('aria-controls', id);
    search.addEventListener('input', filter);
    search.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {event.preventDefault();event.stopPropagation();close(true);}
      else if (event.key === 'Tab') close(true);
      else if (event.key === 'Enter') {event.preventDefault();choose(opened.active);}
      else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const length = opened.matches.length;
        if (length) highlight((opened.active + (event.key === 'ArrowDown' ? 1 : -1) + length) % length, true);
      }
    });
    filter();
    if (last) highlight(opened.matches.length - 1, true);
    search.focus({preventScroll: true});
  }
  document.addEventListener('pointerdown', event => {
    if (opened && !opened.popup.contains(event.target) && !opened.control.trigger.contains(event.target)) close(false);
  });
  document.addEventListener('click', event => {
    const label = event.target.closest('label');
    const control = label && controls.get(label.control);
    if (control) {event.preventDefault();open(control);}
  });
  document.addEventListener('focusin', event => {
    if (opened && !opened.popup.contains(event.target) && event.target !== opened.control.trigger) close(false);
  });
  window.addEventListener('resize', position);
  window.addEventListener('scroll', event => {if (opened && !opened.popup.contains(event.target)) position();}, true);
  window.visualViewport?.addEventListener('resize', position);
  window.visualViewport?.addEventListener('scroll', position);
  new MutationObserver(records => {
    const relevant = records.some(record => record.target.matches?.('select,option,optgroup') || record.type === 'attributes' && record.attributeName === 'hidden' || [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && (node.matches('select') || node.querySelector('select'))));
    if (relevant) {refresh();if (opened && records.some(record => record.target.closest?.('select') === opened.control.select)) filter();}
  }).observe(root.body || root, {subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'selected', 'hidden', 'label']});
  refresh();
}
