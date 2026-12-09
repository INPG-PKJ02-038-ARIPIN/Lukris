import { renderHeroSection } from '../components/dashboard/HeroSection.js';
import { renderQuickCreate } from '../components/dashboard/QuickCreate.js';
import { renderProjectSearchOverlay, renderProjectControls } from '../components/projects/ProjectControls.js';
import { mountProjectsList } from '../components/projects/ProjectList.js';
import { renderLibraryGrid } from '../components/library/LibraryGrid.js';
import { renderTemplatesSection } from '../components/templates/TemplatesGrid.js';
import { renderAiToolsSection } from '../components/ai-tools/AiToolsGrid.js';

export function renderHomePage(container, state) {
  if (!container) return;
  const {
    recentProjects,
    totalRecentCount,
    viewMode,
    sortBy,
    filterType,
    favoritesOnly,
    searchQuery,
    lazyThumbnails,
    libraryCategories,
    activeLibraryCategory,
    libraryPreviewItems,
    loadingLibraryCategory,
    templates,
    aiTools,
    folderSyncStatus
  } = state;

  const needsFolderGrant = Boolean(folderSyncStatus?.needsFolderGrant);

  container.innerHTML = `
    <div class="lk-page-stack">
      ${renderHeroSection()}

      ${needsFolderGrant ? `
        <div class="lk-folder-recovery-banner" role="region" aria-label="Sinkronisasi Folder Lukris">
          <div class="d-flex align-items-start gap-2 min-w-0">
            <span class="lk-folder-recovery-icon"><i class="bi bi-folder2-open"></i></span>
            <div class="min-w-0">
              <div class="small fw-semibold">Pulihkan Project di <code>Documents/Lukris</code></div>
              <div class="lk-muted-xs">Setelah install ulang, hubungkan 1x agar project lama di folder Lukris tampil otomatis.</div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <button type="button" id="btnHomeConnectLukrisFolder" class="btn btn-sm lk-btn-primary" data-action="connect-lukris-folder">
              <i class="bi bi-folder-check me-1"></i>Hubungkan Folder
            </button>
          </div>
        </div>
      ` : ''}

      <section class="lk-section" aria-label="Pilih Project">
        ${renderProjectControls({
          title: 'Pilih Project',
          totalCount: totalRecentCount,
          viewMode,
          sortBy,
          filterType,
          favoritesOnly,
          searchQuery,
          showViewAll: true
        })}
        ${renderProjectSearchOverlay(searchQuery)}
        <div id="lkRecentProjectsContainer"></div>
      </section>

      ${renderQuickCreate()}

      ${renderLibraryGrid(libraryCategories, {
        activeCategory: activeLibraryCategory,
        previewItems: libraryPreviewItems,
        loadingCategory: loadingLibraryCategory,
        compact: true
      })}

      ${renderTemplatesSection(templates, {
        showExploreAll: true,
        title: 'Explore Templates'
      })}

      ${renderAiToolsSection(aiTools, { compact: true })}

      <footer class="lk-home-footer d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div class="lk-muted-xs">
          &copy; 2026 <strong>Lukris</strong> · LUKRIS Studio Video &amp; Motion Editor
        </div>
        <button type="button" id="btnHomeOpenCredits" class="btn btn-sm lk-btn-secondary" data-nav="credits">
          <i class="bi bi-c-circle me-1 text-info"></i>Hak Cipta &amp; Credit
        </button>
      </footer>
    </div>
  `;

  mountProjectsList(container.querySelector('#lkRecentProjectsContainer'), recentProjects, {
    viewMode,
    isTrash: false,
    lazyThumb: lazyThumbnails,
    favoritesOnly,
    hasSearch: Boolean(searchQuery || filterType !== 'all' || favoritesOnly)
  });
}
