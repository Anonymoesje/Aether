/**
 * Minimal tab controller. Wires buttons `.tab[data-tab]` to panels
 * `[data-tab-panel]`. Calls the optional `onChange(tabId)` callback.
 *
 * Also handles the mobile hamburger menu (`#tabMenuToggle` / `#tabMenuList`):
 * on small screens CSS hides the tab list and shows the hamburger; the JS
 * toggles a `.tab-menu-open` class on the nav and keeps the current label
 * in sync. A tab click also auto-closes the menu.
 */
export class Tabs {
    constructor({ onChange } = {}) {
        this.onChange = onChange ?? (() => {});
        this.nav   = document.querySelector('.tab-bar');
        this.tabs  = [...document.querySelectorAll('.tab[data-tab]')];
        this.panels = [...document.querySelectorAll('[data-tab-panel]')];
        this.toggle    = document.getElementById('tabMenuToggle');
        this.menuList  = document.getElementById('tabMenuList');
        this.labelEl   = document.getElementById('tabMenuLabel');

        this.tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                this.select(tab.dataset.tab);
                this._closeMenu();
            });
        });

        if (this.toggle) {
            this.toggle.addEventListener('click', (e) => {
                e.stopPropagation();
                this._toggleMenu();
            });
            // Close when clicking outside the nav.
            document.addEventListener('click', (e) => {
                if (!this.nav || !this.nav.classList.contains('tab-menu-open')) return;
                if (this.nav.contains(e.target)) return;
                this._closeMenu();
            });
            // Close on Esc.
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') this._closeMenu();
            });
        }
    }

    select(id) {
        let activeLabel = '';
        this.tabs.forEach(t => {
            const on = t.dataset.tab === id;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', on ? 'true' : 'false');
            if (on) activeLabel = t.textContent.trim();
        });
        this.panels.forEach(p => {
            p.classList.toggle('hidden', p.dataset.tabPanel !== id);
        });
        if (this.labelEl && activeLabel) this.labelEl.textContent = activeLabel;
        this.onChange(id);
    }

    _toggleMenu() {
        if (!this.nav) return;
        const open = !this.nav.classList.contains('tab-menu-open');
        this.nav.classList.toggle('tab-menu-open', open);
        this.toggle?.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    _closeMenu() {
        if (!this.nav) return;
        this.nav.classList.remove('tab-menu-open');
        this.toggle?.setAttribute('aria-expanded', 'false');
    }
}
