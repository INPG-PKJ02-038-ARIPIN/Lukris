import { renderHeroSection } from '../components/dashboard/HeroSection.js';
import { renderQuickCreate } from '../components/dashboard/QuickCreate.js';
import { renderProjectControls } from '../components/projects/ProjectControls.js';
import { mountProjectsList } from '../components/projects/ProjectList.js';
import { renderLibraryGrid } from '../components/library/LibraryGrid.js';
import { renderTemplatesSection } from '../components/templates/TemplatesGrid.js';
import { renderAiToolsSection } from '../components/ai-tools/AiToolsGrid.js';
import { escapeHtml } from '../coreEngine.js';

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
    externalFolder,
    isNativeAndroid
  } = state;

  const folderConnected = Boolean(externalFolder?.connected);
  const folderLabel = externalFolder?.folderLabel || externalFolder?.defaultMirrorPath || 'Documents/LUKRIS Studio';
  const showFolderBar = Boolean(isNativeAndroid || folderConnected);

  container.innerHTML = `
    <div class="lk-page-stack">
      ${renderHeroSection()}

      <section class="lk-section" aria-label="Recent Projects">
        ${renderProjectControls({
          title: 'Pilih Project',
          totalCount: totalRecentCount,
          viewMode,
          sortBy,
          filterType,
          favoritesOnly,
          showViewAll: true
        })}
        <div id="lkRecentProjectsContainer"></div>
        ${showFolderBar ? `
          <div id="lkFolderSyncBanner" class="lk-folder-sync-bar mt-3 ${folderConnected ? 'is-connected' : ''}">
            <div class="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
              <div class="lk-folder-sync-icon flex-shrink-0">
                <i class="bi ${folderConnected ? 'bi-folder-check text-success' : 'bi-folder-symlink text-info'}"></i>
              </div>
              <div class="min-w-0 flex-grow-1">
                <div class="small fw-semibold text-truncate">
                  ${folderConnected ? `Folder Project: ${escapeHtml(folderLabel)}` : 'Simpan & Pulihkan Project dari Folder HP'}
                </div>
                <div class="lk-muted-xs">
                  ${folderConnected
                    ? 'Project &amp; media tersimpan otomatis. Jika file dihapus di HP, project ikut terhapus.'
                    : 'Hubungkan folder (mis. Documents/LUKRIS Studio) agar project lama otomatis muncul saat instal ulang.'}
                </div>
              </div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-shrink-0">
              ${folderConnected ? `
                <button type="button" id="btnHomeSyncFolder" class="btn btn-sm lk-btn-secondary" data-action="sync-project-folder" title="Sinkronkan ulang dari folder HP">
                  <i class="bi bi-arrow-repeat me-1"></i>Sinkronkan
                </button>
                <button type="button" id="btnHomeConnectFolder" class="btn btn-sm lk-btn-secondary" data-action="connect-project-folder">
                  Ganti Folder
                </button>
              ` : `
                <button type="button" id="btnHomeConnectFolder" class="btn btn-sm lk-btn-primary" data-action="connect-project-folder">
                  <i class="bi bi-folder2-open me-1"></i>Hubungkan Folder
                </button>
              `}
            </div>
          </div>
        ` : ''}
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
