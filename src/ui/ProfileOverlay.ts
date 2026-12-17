import { ASTRONAUT_AVATARS, getAvatarById } from '../profiles/avatars';
import type { PilotProfile, ProfileId } from '../profiles/ProfileTypes';

export interface ProfileOverlayCallbacks {
  onSelectProfile: (profile: PilotProfile) => void;
  onChangeAvatar: (profileId: ProfileId, avatarId: string) => void;
}

/**
 * Laminated paper-optic 4-profile startup Crew Manifest selector
 * (Mickey, Ruben, Meike, Guest), 10-astronaut SVG avatar picker,
 * and active crew pill mounted at top-center of the periscope monitor.
 */
export class ProfileOverlay {
  private readonly modalLayer: HTMLElement;
  private readonly cardEls = new Map<ProfileId, HTMLElement>();
  private readonly avatarSlotEls = new Map<ProfileId, HTMLElement>();
  private readonly settingsTagEls = new Map<ProfileId, HTMLElement>();
  private readonly pickerDrawerEl: HTMLElement;
  private readonly pickerTargetLabelEl: HTMLElement;
  private readonly pickerGridEl: HTMLElement;
  private readonly footerLeftEl: HTMLElement;
  private readonly footerRightEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;

  private readonly cornerPill: HTMLButtonElement;
  private readonly cornerAvatarEl: HTMLElement;
  private readonly cornerNameEl: HTMLElement;

  private profiles: PilotProfile[] = [];
  private activeProfileId: ProfileId = 'mickey';
  private hasChosenProfile = false;
  private modalOpen = true;
  private editingAvatarFor: ProfileId | null = null;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.modalOpen && this.hasChosenProfile && event.code === 'Escape') {
      this.setModalOpen(false);
    }
  };

  constructor(
    cornerHost: HTMLElement,
    initialProfiles: PilotProfile[],
    private readonly callbacks: ProfileOverlayCallbacks
  ) {
    this.profiles = initialProfiles.map((p) => ({ ...p, settings: { ...p.settings } }));

    this.modalLayer = document.createElement('div');
    this.modalLayer.className = 'profile-login-backdrop';
    this.modalLayer.setAttribute('role', 'dialog');
    this.modalLayer.setAttribute('aria-modal', 'true');
    this.modalLayer.setAttribute('aria-label', 'Select Crew Profile');

    this.modalLayer.innerHTML = `
      <article class="checklist-sheet profile-paper-sheet">
        <div class="cl-rings" aria-hidden="true"><i></i><i></i><i></i></div>
        <button type="button" class="cl-close profile-paper-close" data-el="prof-close" title="Resume simulator" hidden>✕ RESUME</button>
        <header class="cl-header">
          <div class="cl-header-top"><span>CREW MANIFEST</span><span>SOYUZ TMA-M</span></div>
          <h1 class="cl-title">Select Crew Profile</h1>
          <div class="cl-subtitle">PERSONAL SETTINGS · COMBINED FLIGHT LOGBOOK</div>
        </header>

        <div class="profile-paper-grid" data-el="prof-grid"></div>

        <section class="profile-paper-picker" data-el="avatar-picker" hidden>
          <div class="profile-picker-header">
            <span>CHOOSE ASTRONAUT AVATAR FOR <strong data-el="picker-target">MICKEY</strong></span>
            <button type="button" class="profile-paper-btn" data-action="close-picker">Done</button>
          </div>
          <div class="profile-avatar-picker-grid" data-el="picker-grid"></div>
        </section>

        <footer class="cl-footer profile-paper-footer">
          <span data-el="prof-foot-left">NO PASSWORD REQUIRED · LOCAL BROWSER LOGBOOK</span>
          <span data-el="prof-foot-right">SHARED REPLAYS VIA LOG ▾ EXPORT / IMPORT</span>
        </footer>
      </article>
    `;
    document.body.appendChild(this.modalLayer);

    this.pickerDrawerEl = this.modalLayer.querySelector('[data-el="avatar-picker"]')!;
    this.pickerTargetLabelEl = this.modalLayer.querySelector('[data-el="picker-target"]')!;
    this.pickerGridEl = this.modalLayer.querySelector('[data-el="picker-grid"]')!;
    this.footerLeftEl = this.modalLayer.querySelector('[data-el="prof-foot-left"]')!;
    this.footerRightEl = this.modalLayer.querySelector('[data-el="prof-foot-right"]')!;
    this.closeBtn = this.modalLayer.querySelector<HTMLButtonElement>('[data-el="prof-close"]')!;

    const gridEl = this.modalLayer.querySelector('[data-el="prof-grid"]')!;
    for (const profile of this.profiles) {
      const card = document.createElement('div');
      card.className = 'profile-paper-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.dataset.profileId = profile.id;
      card.innerHTML = `
        <div class="profile-avatar-circle" data-role="avatar"></div>
        <div class="profile-paper-name">${escapeHtml(profile.name.toUpperCase())}</div>
        <div class="profile-paper-meta" data-role="meta">STANDARD CONFIG</div>
        <button type="button" class="profile-paper-btn" data-action="pick-avatar" title="Choose a different astronaut avatar">
          Change Avatar
        </button>
      `;

      const selectThis = (): void => {
        const current = this.profiles.find((p) => p.id === profile.id);
        if (!current) return;
        this.hasChosenProfile = true;
        this.activeProfileId = current.id;
        this.editingAvatarFor = null;
        this.pickerDrawerEl.hidden = true;
        this.setModalOpen(false);
        this.syncCornerPill(current);
        this.callbacks.onSelectProfile(current);
      };

      card.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.closest('[data-action="pick-avatar"]')) {
          e.stopPropagation();
          this.openAvatarPicker(profile.id);
          return;
        }
        selectThis();
      });

      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectThis();
        }
      });

      gridEl.appendChild(card);
      this.cardEls.set(profile.id, card);
      this.avatarSlotEls.set(profile.id, card.querySelector('[data-role="avatar"]')!);
      this.settingsTagEls.set(profile.id, card.querySelector('[data-role="meta"]')!);
    }

    for (const avatar of ASTRONAUT_AVATARS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'profile-avatar-option';
      btn.dataset.avatarId = avatar.id;
      btn.title = avatar.label;
      btn.innerHTML = `
        <span class="profile-avatar-thumb">${avatar.svg}</span>
        <span class="profile-avatar-label">${escapeHtml(avatar.label)}</span>
      `;
      btn.addEventListener('click', () => {
        if (!this.editingAvatarFor) return;
        const pid = this.editingAvatarFor;
        this.callbacks.onChangeAvatar(pid, avatar.id);
        this.highlightSelectedAvatar(avatar.id);
      });
      this.pickerGridEl.appendChild(btn);
    }

    this.modalLayer.querySelector('[data-action="close-picker"]')!.addEventListener('click', () => {
      this.editingAvatarFor = null;
      this.pickerDrawerEl.hidden = true;
    });

    this.closeBtn.addEventListener('click', () => {
      if (this.hasChosenProfile) {
        this.setModalOpen(false);
      }
    });

    // Corner Pill inside #periscope-panel for switching profile later
    this.cornerPill = document.createElement('button');
    this.cornerPill.type = 'button';
    this.cornerPill.className = 'checklist-tab profile-corner-pill';
    this.cornerPill.title = 'Switch crew profile or change astronaut avatar';
    this.cornerPill.innerHTML = `
      <span class="profile-corner-avatar" data-el="corner-avatar"></span>
      <span data-el="corner-name">MICKEY</span>
    `;
    this.cornerAvatarEl = this.cornerPill.querySelector('[data-el="corner-avatar"]')!;
    this.cornerNameEl = this.cornerPill.querySelector('[data-el="corner-name"]')!;

    this.cornerPill.addEventListener('click', () => {
      this.openSwitcher();
      this.cornerPill.blur();
    });
    cornerHost.appendChild(this.cornerPill);

    window.addEventListener('keydown', this.handleKeyDown);
    this.renderProfiles();
    this.setModalOpen(true);
  }

  public isOpen(): boolean {
    return this.modalOpen;
  }

  public openSwitcher(): void {
    this.editingAvatarFor = null;
    this.pickerDrawerEl.hidden = true;
    this.setModalOpen(true);
  }

  public setProfiles(profiles: PilotProfile[]): void {
    this.profiles = profiles.map((p) => ({ ...p, settings: { ...p.settings } }));
    this.renderProfiles();
    const active = this.profiles.find((p) => p.id === this.activeProfileId);
    if (active) {
      this.syncCornerPill(active);
    }
    if (this.editingAvatarFor) {
      const target = this.profiles.find((p) => p.id === this.editingAvatarFor);
      if (target) {
        this.highlightSelectedAvatar(target.avatarId);
      }
    }
  }

  public setActiveProfile(profile: PilotProfile): void {
    this.activeProfileId = profile.id;
    this.syncCornerPill(profile);
    this.renderProfiles();
  }

  public setCloudMode(enabled: boolean): void {
    if (enabled) {
      this.footerLeftEl.textContent = 'SHARED CREW LOGBOOK · CLOUDFLARE SYNC ACTIVE';
      this.footerRightEl.textContent = 'FLIGHTS & SETTINGS AUTO-SYNC ACROSS DEVICES';
    } else {
      this.footerLeftEl.textContent = 'NO PASSWORD REQUIRED · LOCAL BROWSER LOGBOOK';
      this.footerRightEl.textContent = 'SHARED REPLAYS VIA LOG ▾ EXPORT / IMPORT';
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.modalLayer.remove();
    this.cornerPill.remove();
  }

  private setModalOpen(open: boolean): void {
    this.modalOpen = open;
    this.modalLayer.hidden = !open;
    this.closeBtn.hidden = !this.hasChosenProfile;
  }

  private openAvatarPicker(profileId: ProfileId): void {
    const profile = this.profiles.find((p) => p.id === profileId);
    if (!profile) return;
    this.editingAvatarFor = profileId;
    this.pickerTargetLabelEl.textContent = profile.name.toUpperCase();
    this.highlightSelectedAvatar(profile.avatarId);
    this.pickerDrawerEl.hidden = false;
  }

  private highlightSelectedAvatar(avatarId: string): void {
    this.pickerGridEl.querySelectorAll<HTMLElement>('.profile-avatar-option').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.avatarId === avatarId);
    });
  }

  private renderProfiles(): void {
    for (const profile of this.profiles) {
      const slot = this.avatarSlotEls.get(profile.id);
      const card = this.cardEls.get(profile.id);
      const metaEl = this.settingsTagEls.get(profile.id);
      const avatar = getAvatarById(profile.avatarId);
      if (slot) {
        slot.innerHTML = avatar.svg;
        slot.style.setProperty('--avatar-accent', avatar.accent);
      }
      if (card) {
        card.classList.toggle('is-active', this.hasChosenProfile && profile.id === this.activeProfileId);
      }
      if (metaEl) {
        const badges: string[] = [];
        if (profile.settings.timeWarp > 1) badges.push(`${profile.settings.timeWarp}×`);
        if (profile.settings.invertTranslation || profile.settings.invertRotation) badges.push('INV CTRL');
        if (profile.settings.invertMfdTranslation || profile.settings.invertMfdRotation) badges.push('INV MFD');
        if (profile.settings.invertPeriscope) badges.push('180° SCOPE');
        metaEl.textContent = badges.length > 0 ? badges.join(' · ') : 'STANDARD CONFIG';
      }
    }
  }

  private syncCornerPill(profile: PilotProfile): void {
    const avatar = getAvatarById(profile.avatarId);
    this.cornerAvatarEl.innerHTML = avatar.svg;
    this.cornerNameEl.textContent = profile.name.toUpperCase();
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
