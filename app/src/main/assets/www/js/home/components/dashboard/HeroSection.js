export function renderHeroSection() {
  return `
    <section class="lk-hero-card" aria-label="Create New Project">
      <div class="row align-items-center g-3 position-relative">
        <div class="col-12 col-lg-7">
          <div class="lk-hero-eyebrow mb-2">
            <span class="lk-eyebrow-dot"></span>
            <span>LUKRIS CREATIVE SUITE</span>
          </div>
          <h2 class="lk-hero-title mb-2">Pilih atau Buat Project</h2>
          <p class="lk-hero-subtitle mb-4">Pilih project yang ingin dibuka atau buat project baru untuk masuk ke editor.</p>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" id="btnHeroNewProject" class="btn lk-btn-primary" data-action="open-new-project">
              <i class="bi bi-plus-lg me-2"></i>Buat Project Baru
            </button>
            <button type="button" id="btnHeroImportProject" class="btn lk-btn-secondary" data-action="import-project">
              <i class="bi bi-file-earmark-arrow-up me-2"></i>Import Project
            </button>
          </div>
        </div>
        <div class="col-12 col-lg-5 d-none d-sm-flex justify-content-lg-end justify-content-center">
          <div class="lk-hero-illustration" aria-hidden="true">
            <svg viewBox="0 0 340 190" fill="none" xmlns="http://www.w3.org/2000/svg" class="lk-hero-svg">
              <defs>
                <linearGradient id="lkHeroFrameA" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="var(--lk-accent, #A3FF12)" stop-opacity="0.32"/>
                  <stop offset="100%" stop-color="#6366F1" stop-opacity="0.06"/>
                </linearGradient>
                <linearGradient id="lkHeroWave" x1="0" y1="0" x2="340" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="var(--lk-accent, #A3FF12)"/>
                  <stop offset="55%" stop-color="var(--lk-accent-hover, #BEFF52)"/>
                  <stop offset="100%" stop-color="#818CF8"/>
                </linearGradient>
              </defs>
              <!-- Minimalist abstract overlapping motion frames -->
              <rect x="44" y="24" width="186" height="112" rx="14" fill="rgba(16,19,28,0.75)" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>
              <rect x="92" y="42" width="198" height="120" rx="14" fill="url(#lkHeroFrameA)" stroke="rgba(var(--lk-accent-rgb, 163, 255, 18), 0.38)" stroke-width="1.4"/>
              <!-- Precision aperture rings -->
              <circle cx="238" cy="86" r="28" stroke="rgba(255,255,255,0.18)" stroke-width="1.2" stroke-dasharray="4 4"/>
              <circle cx="238" cy="86" r="14" fill="rgba(var(--lk-accent-rgb, 163, 255, 18), 0.18)" stroke="var(--lk-accent, #A3FF12)" stroke-width="1.4"/>
              <!-- Bezier motion curve -->
              <path d="M22 146 C 95 146, 126 52, 198 86 C 242 106, 272 48, 318 44" stroke="url(#lkHeroWave)" stroke-width="2.2" stroke-linecap="round"/>
              <circle cx="122" cy="100" r="4.5" fill="var(--lk-bg, #090B10)" stroke="var(--lk-accent, #A3FF12)" stroke-width="2"/>
              <circle cx="198" cy="86" r="4.5" fill="var(--lk-bg, #090B10)" stroke="#818CF8" stroke-width="2"/>
              <circle cx="294" cy="48" r="3.5" fill="var(--lk-accent, #A3FF12)"/>
              <!-- Subtle keyframe diamond -->
              <rect x="155" y="138" width="9" height="9" rx="1.5" transform="rotate(45 159.5 142.5)" fill="var(--lk-accent, #A3FF12)" fill-opacity="0.85"/>
            </svg>
          </div>
        </div>
      </div>
    </section>
  `;
}
