/**
 * Lightweight searchable combobox. One shared popover instance is attached
 * to `<body>` and re-used by every `.we-combobox` trigger on the page, so
 * a workflow with 90+ operations does not pay 90+ panel-DOM copies.
 *
 * Trigger structure (rendered by the caller):
 *
 *     <button type="button" class="we-combobox" data-value="lambda-1024">
 *         <span class="we-combobox-label">Lambda 1024MB (x86_64)</span>
 *         <span class="we-combobox-caret">▾</span>
 *     </button>
 *
 * Use `attachCombobox(trigger, { items, getValue, onSelect })` per trigger.
 * `items` is an array of `{ value, label, group? }`. The popover groups by
 * `group` and filters on the visible label as the user types.
 */

let SHARED = null;

class SearchableSelectSingleton {
    constructor() {
        this.panel = document.createElement('div');
        this.panel.className = 'we-combobox-panel hidden';
        this.panel.setAttribute('role', 'listbox');
        this.panel.innerHTML = `
            <div class="we-combobox-search-wrap">
                <input type="text" class="we-combobox-search"
                       placeholder="Search…" aria-label="Search compute instances"
                       autocomplete="off" spellcheck="false">
            </div>
            <div class="we-combobox-list"></div>
            <div class="we-combobox-empty hidden">No matches</div>
        `;
        document.body.appendChild(this.panel);

        this.search       = this.panel.querySelector('.we-combobox-search');
        this.list         = this.panel.querySelector('.we-combobox-list');
        this.empty        = this.panel.querySelector('.we-combobox-empty');
        this.currentItems = [];
        this.activeIndex  = -1;
        this.trigger      = null;
        this.onSelect     = null;

        this.search.addEventListener('input', () => { this._filter(); });
        this.search.addEventListener('keydown', e => this._onKeyDown(e));
        this.list.addEventListener('click', e => {
            const item = e.target.closest('[data-value]');
            if (item) this._commit(item.dataset.value);
        });
        document.addEventListener('mousedown', e => {
            if (this.panel.classList.contains('hidden')) return;
            if (this.panel.contains(e.target) || this.trigger?.contains(e.target)) return;
            this.close();
        });
        window.addEventListener('resize', () => this._reflowOrClose());
        // Reposition the panel on page scroll. Close it only when the
        // trigger has scrolled out of view. Scrolls inside the popover
        // itself are ignored.
        window.addEventListener('scroll', e => {
            if (this.panel.classList.contains('hidden')) return;
            const t = e.target;
            // Scrolls inside the popover or its trigger -> ignore entirely.
            if (t && t.nodeType === 1
                && (this.panel.contains(t) || this.trigger?.contains(t))) {
                return;
            }
            this._reflowOrClose();
        }, true);
    }

    /** Re-anchor the panel to the trigger; close only if the trigger is
     *  not visible anymore (scrolled past, hidden, detached). */
    _reflowOrClose() {
        if (!this.trigger || !this.trigger.isConnected) {
            this.close();
            return;
        }
        const r = this.trigger.getBoundingClientRect();
        const vH = window.innerHeight || document.documentElement.clientHeight;
        const vW = window.innerWidth  || document.documentElement.clientWidth;
        const triggerVisible = r.bottom > 0 && r.top < vH && r.right > 0 && r.left < vW;
        if (!triggerVisible) {
            this.close();
            return;
        }
        this._position(this.trigger);
    }

    open(trigger, items, currentValue, onSelect) {
        this.trigger      = trigger;
        this.currentItems = items;
        this.onSelect     = onSelect;
        this.search.value = '';
        this._renderList(items, currentValue);
        this._position(trigger);
        this.panel.classList.remove('hidden');
        // Focus search asynchronously so the click that opened us does not
        // immediately blur it.
        setTimeout(() => this.search.focus(), 0);
    }

    close() {
        if (this.panel.classList.contains('hidden')) return;
        this.panel.classList.add('hidden');
        this.trigger?.classList.remove('we-combobox-open');
        this.trigger = null;
        this.onSelect = null;
        this.currentItems = [];
        this.activeIndex = -1;
    }

    _position(trigger) {
        const r = trigger.getBoundingClientRect();
        // Popover width: aim for 440 px so long compute-instance labels
        // fit on one line. Clamp to the viewport so it never overflows
        // on narrow screens.
        const margin    = 8;
        const maxW      = window.innerWidth - margin * 2;
        const desiredW  = Math.min(440, maxW);
        const maxLeft   = window.innerWidth - desiredW - margin;
        const left      = Math.max(margin, Math.min(maxLeft, r.left));
        const top       = r.bottom + 4 + window.scrollY;
        this.panel.style.left = `${left + window.scrollX}px`;
        this.panel.style.top  = `${top}px`;
        this.panel.style.minWidth = `${Math.max(r.width, desiredW)}px`;
        this.panel.style.maxWidth = `${maxW}px`;
        trigger.classList.add('we-combobox-open');
    }

    _renderList(items, currentValue) {
        // Group items, preserving group order from first appearance.
        const groupOrder = [];
        const groups = new Map();
        for (const it of items) {
            const g = it.group ?? 'Other';
            if (!groups.has(g)) { groups.set(g, []); groupOrder.push(g); }
            groups.get(g).push(it);
        }
        const parts = [];
        for (const g of groupOrder) {
            parts.push(`<div class="we-combobox-group">${escapeHtml(g)}</div>`);
            for (const it of groups.get(g)) {
                const sel = it.value === currentValue ? ' we-combobox-selected' : '';
                // Native title tooltip carries the full label + id so a row
                // that gets clipped at the right edge of the popover (or a
                // narrow popover on mobile) still reveals its full content
                // on hover/long-press.
                const tip = `${it.label}${it.value ? `  (${it.value})` : ''}`;
                parts.push(
                    `<div class="we-combobox-item${sel}" role="option"`
                    + ` data-value="${escapeAttr(it.value)}"`
                    + ` title="${escapeAttr(tip)}"`
                    + (it.value === currentValue ? ' aria-selected="true"' : '')
                    + `><span class="we-combobox-item-label">${escapeHtml(it.label)}</span></div>`
                );
            }
        }
        this.list.innerHTML = parts.join('');
        this.empty.classList.add('hidden');
        // Scroll the currently-selected item into view.
        const sel = this.list.querySelector('.we-combobox-selected');
        if (sel) sel.scrollIntoView({ block: 'center' });
        this.activeIndex = -1;
    }

    _filter() {
        const q = this.search.value.trim().toLowerCase();
        const rows = this.list.querySelectorAll('.we-combobox-item, .we-combobox-group');
        let visibleCount = 0;
        let lastGroup = null;
        let groupHasVisible = false;
        const flushGroup = () => {
            if (lastGroup) lastGroup.classList.toggle('hidden', !groupHasVisible);
        };
        for (const el of rows) {
            if (el.classList.contains('we-combobox-group')) {
                flushGroup();
                lastGroup = el;
                groupHasVisible = false;
                continue;
            }
            const label = el.querySelector('.we-combobox-item-label')?.textContent.toLowerCase() ?? '';
            const value = el.dataset.value?.toLowerCase() ?? '';
            const match = q === '' || label.includes(q) || value.includes(q);
            el.classList.toggle('hidden', !match);
            if (match) { visibleCount++; groupHasVisible = true; }
        }
        flushGroup();
        this.empty.classList.toggle('hidden', visibleCount > 0);
        this.activeIndex = -1;
        this._setActive(0);
    }

    _setActive(idx) {
        const visible = [...this.list.querySelectorAll('.we-combobox-item:not(.hidden)')];
        if (!visible.length) { this.activeIndex = -1; return; }
        const clamped = Math.max(0, Math.min(visible.length - 1, idx));
        this.list.querySelectorAll('.we-combobox-item').forEach(el => el.classList.remove('we-combobox-active'));
        visible[clamped].classList.add('we-combobox-active');
        visible[clamped].scrollIntoView({ block: 'nearest' });
        this.activeIndex = clamped;
    }

    _onKeyDown(e) {
        const visible = [...this.list.querySelectorAll('.we-combobox-item:not(.hidden)')];
        if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            this._setActive(this.activeIndex < 0 ? 0 : this.activeIndex + 1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this._setActive(this.activeIndex < 0 ? visible.length - 1 : this.activeIndex - 1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const idx = this.activeIndex >= 0 ? this.activeIndex : 0;
            if (visible[idx]) this._commit(visible[idx].dataset.value);
        }
    }

    _commit(value) {
        const item = this.currentItems.find(i => i.value === value);
        if (item && this.trigger && this.onSelect) this.onSelect(value, item);
        this.close();
    }
}

function getSingleton() {
    if (!SHARED) SHARED = new SearchableSelectSingleton();
    return SHARED;
}

/**
 * Attach combobox behavior to a trigger button. Repeated calls on the
 * same trigger reset the configuration. Returns a `dispose()` function.
 */
export function attachCombobox(trigger, { items, getValue, onSelect }) {
    // Seed the trigger's native tooltip with the currently-selected item's
    // full label + id. The trigger renders a truncated single-line label,
    // so hover reveals the full text without needing to open the dropdown.
    const refreshTitle = (value, item) => {
        const i = item ?? items.find(x => x.value === value);
        const tip = i ? `${i.label}  (${i.value})` : (value || '');
        if (tip) trigger.setAttribute('title', tip);
    };
    refreshTitle(getValue());

    const handler = (e) => {
        e.preventDefault();
        getSingleton().open(trigger, items, getValue(), (value, item) => {
            // Update the trigger label so the change is visible immediately.
            const label = trigger.querySelector('.we-combobox-label');
            if (label) label.textContent = item?.label ?? value;
            trigger.dataset.value = value;
            refreshTitle(value, item);
            onSelect(value, item);
        });
    };
    trigger.addEventListener('click', handler);
    return () => trigger.removeEventListener('click', handler);
}

function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}
function escapeAttr(s) { return escapeHtml(s); }
