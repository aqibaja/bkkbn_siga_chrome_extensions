// ═══════════════════════════════════════════════════════════
// SIGA Smart Downloader — Audit & File Verification Engine
// Multi-Level: Desa, Kecamatan, & Kabupaten/Kota
// ═══════════════════════════════════════════════════════════

(function () {
  'use strict';

  // ── Master Wilayah Data Store ───────────────────────────
  let masterKab = new Map();             // kabCode ('01'..'18','71'..'75') -> kabObj
  let masterKec = new Map();             // shortCode ('0101') -> kecObj
  let masterDesa = [];                   // Array semua desa (6.500 desa)
  let masterDesaByFullCode = new Map();  // '01012001', '1101012001', '012001' -> desaObj
  let masterDesaByNameKey = new Map();   // 'KAB_KEC_DESA' -> desaObj
  let masterDesaByKecDesa = new Map();   // 'KEC_DESA' -> desaObj
  let masterDesaByKabDesaCode = new Map();// '01_2001' -> desaObj
  let masterKecByCode = new Map();       // '0101', '110101' -> kecObj
  let masterKecByName = new Map();       // 'KAB_KEC' -> kecObj

  let bulananUrls = [];                  // Dari url-bulanan.json
  let tahunanUrls = [];                  // Dari url-tahunan.json

  // ── Scanned & Evaluation State ───────────────────────────
  let rawSpreadsheetFiles = [];          // Raw files terpilih dari 1 atau banyak folder
  let scannedFolders = [];               // Daftar folder root terpindai: [{ name, count }]
  let parsedFiles = [];                  // File yang berhasil di-parse
  let zeroKbFiles = [];                  // File berukuran <= zeroKbThreshold
  let duplicateGroups = [];              // Grup file duplikat (dobel download pada entitas+tabel+periode yang sama)
  let duplicateExcessFiles = [];         // Salinan duplikat berlebih selain 1 file utama terbaik
  let intruderFiles = [];                // File penyusup / berasal dari tabel lain di dalam folder target
  let detectedTables = [];               // Tabel yang dievaluasi (sorted natural)
  let entityMap = {};                    // Map entitas -> status ketersediaan file tabel
  let tableSummary = {};                 // Ringkasan ketersediaan per tabel
  let totalMissingFiles = 0;
  let totalZeroKbInEntities = 0;         // Jumlah slot entitas+tabel yang hanya punya file 0 KB
  let folderName = '';
  let detectedPeriode = '';
  let detectedTahun = '';
  let detectedTipe = 'dallap';
  let detectedJenisLaporan = '';
  let detectedSasaran = '';

  // ── Configuration State ─────────────────────────────────
  // 'auto' | 'desa_kab' | 'desa_kec' | 'kec_kab' | 'kec_prov' | 'kab_prov' | 'zero_kb'
  let auditScope = 'auto';
  let configKab = '';                    // Kode Kab (misal '01')
  let configKec = '';                    // Kode Kec (misal '0101')
  let folderMode = 'auto';               // 'auto' | 'kab' | 'tabel' | 'tabel_kab' | 'none'
  let expectedTablesMode = 'auto';       // 'auto' | 'tahunan' | 'bulanan' | 'custom'
  let customTables = '';
  let zeroKbThreshold = 0;               // Ambang batas byte (default 0 B = 0 KB)
  let treatZeroKbAsMissing = true;       // Anggap 0 KB sebagai rusak / kurang pada audit kelengkapan

  // Effective Scope setelah evaluasi
  let activeEffectiveScope = 'desa_kab'; // Tingkat yang sedang aktif di dashboard
  let activeEffectiveKab = '';
  let activeEffectiveKec = '';

  // ── Dashboard Filter State ──────────────────────────────
  let activeTabFilter = 'missing';       // 'missing' | 'all' | 'complete'
  let searchQuery = '';
  let selectedFilterKab = '';
  let selectedFilterKec = '';
  let selectedFilterTable = '';

  // Zero-KB Panel Filter & Retry Modal State
  let zeroKbSearchQuery = '';
  let zeroKbFilterKab = '';
  let zeroKbFilterTable = '';
  let zeroKbFilterLevel = '';
  let zeroKbHideHasValid = false;
  let dupSearchQuery = '';
  let dupFilterKab = '';
  let dupFilterTable = '';
  let intruderSearchQuery = '';
  let intruderFilterTable = '';
  let intruderFilterExpected = '';
  let kabCoverageRows = [];              // Ringkasan kelengkapan per (Kab/Kota, Tingkat, Tabel, Periode)
  let coverageSearchQuery = '';
  let coverageFilterKab = '';
  let coverageFilterTable = '';
  let coverageOnlyIncomplete = true;
  let pendingRetryItems = [];            // Item terstandardisasi untuk dimasukkan ke antrean
  let pendingRetrySource = 'missing';    // 'missing' | 'zerokb' | 'coverage' | 'content_dup'
  let pendingDeleteMode = 'zerokb';      // 'zerokb' | 'duplicates' | 'content_dup' | 'intruders'
  let pendingDeleteTargets = [];         // Target file untuk modal hapus di disk

  // Content Audit State (Nama Beda tapi Isi Sama)
  let contentAuditRunId = 0;
  let contentDupGroups = [];
  let contentDupItems = [];
  let swappedPathSet = new Set();

  // ── DOM Elements: Header & Controls ─────────────────────
  const btnContentAuditStatus = document.getElementById('btn-content-audit-status');
  const btnAppendFolder = document.getElementById('btn-append-folder');
  const btnReselectFolder = document.getElementById('btn-reselect-folder');
  const btnReconfig = document.getElementById('btn-reconfig');
  const btnCopySummary = document.getElementById('btn-copy-summary');
  const btnExportCsv = document.getElementById('btn-export-csv');
  const btnCopyMissingOnly = document.getElementById('btn-copy-missing-only');
  const btnQueueRetry = document.getElementById('btn-queue-retry');

  // Config Form
  const configManualScope = document.getElementById('config-manual-scope');
  const configKabCol = document.getElementById('config-kab-col');
  const configKabSelect = document.getElementById('config-kab');
  const configKecSelect = document.getElementById('config-kec');
  const configKecCol = document.getElementById('config-kec-col');
  const configFolderModeSelect = document.getElementById('config-folder-mode-select');
  const configExpectedTablesSelect = document.getElementById('config-expected-tables-select');
  const customTablesWrap = document.getElementById('custom-tables-wrap');
  const inputCustomTables = document.getElementById('input-custom-tables');
  const configTreatZeroKbMissing = document.getElementById('config-treat-zerokb-missing');
  const configSizeThreshold = document.getElementById('config-size-threshold');

  // Scope Live Switcher & Scanned Folders Bar (Dashboard)
  const dashboardScopeBadge = document.getElementById('dashboard-scope-badge');
  const dashboardScopeSubinfo = document.getElementById('dashboard-scope-subinfo');
  const quickScopeSelect = document.getElementById('quick-scope-select');
  const quickKabSelect = document.getElementById('quick-kab-select');
  const quickKecSelect = document.getElementById('quick-kec-select');
  const btnApplyQuickScope = document.getElementById('btn-apply-quick-scope');
  const scannedFoldersBar = document.getElementById('scanned-folders-bar');
  const scannedFoldersList = document.getElementById('scanned-folders-list');
  const btnBarAppendFolder = document.getElementById('btn-bar-append-folder');

  // File Picker & Dropzone
  const dropzone = document.getElementById('dropzone');
  const folderInput = document.getElementById('folder-input');
  const folderAppendInput = document.getElementById('folder-append-input');
  const btnChooseFolder = document.getElementById('btn-choose-folder');

  // Sections
  const dropzoneSection = document.getElementById('dropzone-section');
  const loadingSection = document.getElementById('loading-section');
  const dashboardSection = document.getElementById('dashboard-section');
  const sectionKabCoverage = document.getElementById('section-kab-coverage');
  const sectionIntruderFiles = document.getElementById('section-intruder-files');
  const sectionZeroKb = document.getElementById('section-zero-kb');
  const sectionDuplicates = document.getElementById('section-duplicates');
  const sectionContentDuplicates = document.getElementById('section-content-duplicates');
  const sectionTableSummary = document.getElementById('section-table-summary');
  const sectionMatrix = document.getElementById('section-matrix');

  // Coverage Panel Elements (Target Wajib vs Sehat vs 0 KB vs Belum Ada)
  const coverageTotalNeededBadge = document.getElementById('coverage-total-needed-badge');
  const btnCoverageQueueAll = document.getElementById('btn-coverage-queue-all');
  const inputCoverageSearch = document.getElementById('input-coverage-search');
  const selectCoverageKab = document.getElementById('select-coverage-kab');
  const selectCoverageTable = document.getElementById('select-coverage-table');
  const checkCoverageOnlyIncomplete = document.getElementById('check-coverage-only-incomplete');
  const coverageTbody = document.getElementById('coverage-tbody');
  const coverageTableInfo = document.getElementById('coverage-table-info');

  const loadingTitle = document.getElementById('loading-title');
  const loadingDetail = document.getElementById('loading-detail');
  const loadingFill = document.getElementById('loading-progress-fill');

  // KPI Stats
  const cardTotalFilesStat = document.getElementById('card-total-files-stat');
  const statDupJumpPill = document.getElementById('stat-dup-jump-pill');
  const statTotalFiles = document.getElementById('stat-total-files');
  const statFolderName = document.getElementById('stat-folder-name');
  const cardTablesStat = document.getElementById('card-tables-stat');
  const statIntruderJumpPill = document.getElementById('stat-intruder-jump-pill');
  const statTablesLabel = document.getElementById('stat-tables-label');
  const statTotalTables = document.getElementById('stat-total-tables');
  const statTablesList = document.getElementById('stat-tables-list');
  const statTotalItems = document.getElementById('stat-total-items');
  const statTargetLabel = document.getElementById('stat-target-label');
  const statMasterInfo = document.getElementById('stat-master-info');
  const statMissingCount = document.getElementById('stat-missing-count');
  const statMissingLabel = document.getElementById('stat-missing-label');
  const statMissingFilesTotal = document.getElementById('stat-missing-files-total');
  const cardZeroKbStat = document.getElementById('card-zerokb-stat');
  const statZeroKbLabel = document.getElementById('stat-zerokb-label');
  const statZeroKbCount = document.getElementById('stat-zerokb-count');
  const statZeroKbSub = document.getElementById('stat-zerokb-sub');
  const statCompletenessLabel = document.getElementById('stat-completeness-label');
  const statCompletenessPct = document.getElementById('stat-completeness-pct');
  const statCompletenessBar = document.getElementById('stat-completeness-bar');

  // Zero-KB Panel Elements
  const zerokbSectionTitle = document.getElementById('zerokb-section-title');
  const zerokbSectionDesc = document.getElementById('zerokb-section-desc');
  const dashboardSizeThreshold = document.getElementById('dashboard-size-threshold');
  const zerokbBadgeCount = document.getElementById('zerokb-badge-count');
  const zerokbInsightCard = document.getElementById('zerokb-insight-card');
  const zerokbInsightSummary = document.getElementById('zerokb-insight-summary');
  const zerokbInsightTables = document.getElementById('zerokb-insight-tables');
  const zerokbInsightKabs = document.getElementById('zerokb-insight-kabs');
  const zerokbSelectAll = document.getElementById('zerokb-select-all');
  const zerokbSelectedCount = document.getElementById('zerokb-selected-count');
  const zerokbHideHasValidCheck = document.getElementById('zerokb-hide-has-valid');
  const btnZeroKbCopy = document.getElementById('btn-zerokb-copy');
  const btnZeroKbExportCsv = document.getElementById('btn-zerokb-export-csv');
  const btnZeroKbDeleteDisk = document.getElementById('btn-zerokb-delete-disk');
  const btnZeroKbQueueRetry = document.getElementById('btn-zerokb-queue-retry');
  const inputZeroKbSearch = document.getElementById('input-zerokb-search');
  const btnClearZeroKbSearch = document.getElementById('btn-clear-zerokb-search');
  const selectZeroKbKab = document.getElementById('select-zerokb-kab');
  const selectZeroKbTable = document.getElementById('select-zerokb-table');
  const selectZeroKbLevel = document.getElementById('select-zerokb-level');
  const zerokbTbody = document.getElementById('zerokb-tbody');
  const zerokbTableInfo = document.getElementById('zerokb-table-info');
  const zerokbDeleteHint = document.getElementById('zerokb-delete-hint');

  // Duplicates Panel Elements
  const dupSectionTitle = document.getElementById('dup-section-title');
  const dupSectionDesc = document.getElementById('dup-section-desc');
  const dupBadgeCount = document.getElementById('dup-badge-count');
  const dupSelectAll = document.getElementById('dup-select-all');
  const dupSelectedCount = document.getElementById('dup-selected-count');
  const btnDupCopy = document.getElementById('btn-dup-copy');
  const btnDupDeleteDisk = document.getElementById('btn-dup-delete-disk');
  const inputDupSearch = document.getElementById('input-dup-search');
  const selectDupKab = document.getElementById('select-dup-kab');
  const selectDupTable = document.getElementById('select-dup-table');
  const dupTbody = document.getElementById('dup-tbody');
  const dupTableInfo = document.getElementById('dup-table-info');

  // Intruder Table Files Panel Elements (File Penyusup)
  const intruderSectionTitle = document.getElementById('intruder-section-title');
  const intruderBadgeCount = document.getElementById('intruder-badge-count');
  const intruderSelectAll = document.getElementById('intruder-select-all');
  const intruderSelectedCount = document.getElementById('intruder-selected-count');
  const btnIntruderCopy = document.getElementById('btn-intruder-copy');
  const btnIntruderDeleteDisk = document.getElementById('btn-intruder-delete-disk');
  const inputIntruderSearch = document.getElementById('input-intruder-search');
  const selectIntruderTable = document.getElementById('select-intruder-table');
  const selectIntruderExpected = document.getElementById('select-intruder-expected');
  const intruderTbody = document.getElementById('intruder-tbody');
  const intruderTableInfo = document.getElementById('intruder-table-info');

  // Content Duplicates Panel Elements (Nama Beda, Isi Sama)
  const contentDupTitle = document.getElementById('content-dup-title');
  const contentDupDesc = document.getElementById('content-dup-desc');
  const contentDupBadge = document.getElementById('content-dup-badge');
  const contentDupSelectAll = document.getElementById('content-dup-select-all');
  const contentDupSelectedCount = document.getElementById('content-dup-selected-count');
  const btnContentDupCopy = document.getElementById('btn-content-dup-copy');
  const btnContentDupDelete = document.getElementById('btn-content-dup-delete');
  const btnContentDupQueue = document.getElementById('btn-content-dup-queue');
  const contentDupTbody = document.getElementById('content-dup-tbody');
  const contentDupTableInfo = document.getElementById('content-dup-table-info');

  // Banners & Section Headers
  const alertBanner = document.getElementById('alert-banner');
  const alertTitle = document.getElementById('alert-title');
  const alertDesc = document.getElementById('alert-desc');
  const sectionTopMissing = document.getElementById('section-top-missing');
  const topMissingTitle = document.getElementById('top-missing-title');
  const topMissingDesc = document.getElementById('top-missing-desc');
  const topMissingBadge = document.getElementById('top-missing-badge');
  const topMissingGrid = document.getElementById('top-missing-grid');
  const tableSummaryGrid = document.getElementById('table-summary-grid');

  // Insight Breakdown Elements
  const missingInsightCard = document.getElementById('missing-insight-card');
  const insightTitle = document.getElementById('insight-title');
  const insightSubtitle = document.getElementById('insight-subtitle');
  const insightDistContent = document.getElementById('insight-dist-content');
  const insightTablesContent = document.getElementById('insight-tables-content');
  const insightKabsContent = document.getElementById('insight-kabs-content');

  // Matrix Controls & Table
  const matrixThead = document.getElementById('matrix-thead');
  const matrixTbody = document.getElementById('matrix-tbody');
  const inputSearch = document.getElementById('input-search');
  const btnClearSearch = document.getElementById('btn-clear-search');
  const selectFilterKab = document.getElementById('select-filter-kab');
  const selectFilterKec = document.getElementById('select-filter-kec');
  const selectFilterTable = document.getElementById('select-filter-table');
  const tableInfo = document.getElementById('table-info');

  const tabCountMissing = document.getElementById('tab-count-missing');
  const tabCountAll = document.getElementById('tab-count-all');
  const tabCountComplete = document.getElementById('tab-count-complete');

  // Modal Retry
  const modalQueueRetry = document.getElementById('modal-queue-retry');
  const modalRetryTitle = document.getElementById('modal-retry-title');
  const modalRetryDesc = document.getElementById('modal-retry-desc');
  const modalSelectFolderMode = document.getElementById('modal-select-folder-mode');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const btnCancelModal = document.getElementById('btn-cancel-modal');
  const btnConfirmQueueFail = document.getElementById('btn-confirm-queue-fail');
  const checkOverwriteExisting = document.getElementById('check-overwrite-existing');
  const checkCleanOldQueue = document.getElementById('check-clean-old-queue');
  const modalTotalMissingFiles = document.getElementById('modal-total-missing-files');
  const modalTotalMissingKecs = document.getElementById('modal-total-missing-kecs');
  const modalMissingKecsText = document.getElementById('modal-missing-kecs-text');
  const modalMissingTablesText = document.getElementById('modal-missing-tables-text');

  // Modal Konfirmasi Hapus 0 KB / Duplikat
  const modalConfirmDelete = document.getElementById('modal-confirm-delete');
  const deleteModalTitle = document.getElementById('delete-modal-title');
  const deleteModalDesc = document.getElementById('delete-modal-desc');
  const btnCloseDeleteModal = document.getElementById('btn-close-delete-modal');
  const btnCancelDeleteModal = document.getElementById('btn-cancel-delete-modal');
  const btnConfirmDeleteNow = document.getElementById('btn-confirm-delete-now');
  const deleteModalCount = document.getElementById('delete-modal-count');
  const deleteModalPreview = document.getElementById('delete-modal-preview');
  const deleteModalNote = document.getElementById('delete-modal-note');
  const deleteModalError = document.getElementById('delete-modal-error');

  // Toast
  const toast = document.getElementById('toast');
  let toastTimer = null;

  function showToast(message, type = 'info') {
    if (toastTimer) clearTimeout(toastTimer);
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    toastTimer = setTimeout(() => {
      toast.className = 'toast';
    }, 3800);
  }

  function cleanKey(str) {
    return (str || '').toString().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function formatTitle(str) {
    if (!str) return '';
    return str.replace(/_/g, ' ')
              .toLowerCase()
              .replace(/\b[a-z]/g, c => c.toUpperCase());
  }

  function naturalSortTables(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatFileSize(bytes) {
    const b = Number(bytes) || 0;
    if (b === 0) return '0 B (0 KB)';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  // Normalisasi Nama Tabel ke format standar SIGA (misal "TABEL 1" / "Tabel 1" / "tabel1" -> "Tabel1", "Tabel 4A" -> "Tabel4A")
  function normalizeTableName(raw) {
    if (!raw) return '';
    const clean = String(raw).trim().replace(/\s*\(\d+\)$/, '').trim();
    const m = clean.match(/^tabel\s*([0-9]+[A-Za-z_]*.*)$/i);
    if (m) {
      // Format standar PascalCase: "Tabel" + angka + huruf kapital (misal "4A", "5B", "1")
      const suffix = m[1].replace(/\s+/g, '').toUpperCase();
      return `Tabel${suffix}`;
    }
    return clean;
  }

  const NON_TABEL_SUBMENU_META = {
    'monitoring-krs': { menu: 'verval-krs', tableLabel: 'Monitoring-KRS', urlId: 'monitoring-krs', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/monitoring-krs' },
    'krs-keluarga': { menu: 'verval-krs', tableLabel: 'KRS-Keluarga', urlId: 'krs-keluarga', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/form/stunting' },
    'rekap-keluarga': { menu: 'rekapitulasi', tableLabel: 'Rekap-Keluarga', urlId: 'rekap-keluarga', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/rekapitulasi' },
    'catin': { menu: 'pendaftaran-elsimil', tableLabel: 'Catin', urlId: 'catin', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/elsimil/catin' },
    'ibu-hamil': { menu: 'pendaftaran-elsimil', tableLabel: 'Ibu-Hamil', urlId: 'ibu-hamil', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/elsimil/bumil' },
    'pascapersalinan': { menu: 'pendaftaran-elsimil', tableLabel: 'Pascapersalinan', urlId: 'pascapersalinan', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/elsimil/pascasalin' },
    'baduta': { menu: 'pendaftaran-elsimil', tableLabel: 'Baduta', urlId: 'baduta', defaultUrl: 'https://newsiga-siga.kemendukbangga.go.id/#/elsimil/baduta' }
  };

  function getNonTabelMeta(tipeOrTable) {
    const k = String(tipeOrTable || '').trim().toLowerCase().replace(/[_\s]+/g, '-');
    if (NON_TABEL_SUBMENU_META[k]) return { key: k, ...NON_TABEL_SUBMENU_META[k] };
    if (k === 'monitoring-verval-krs' || k === 'monitoringkrs') return { key: 'monitoring-krs', ...NON_TABEL_SUBMENU_META['monitoring-krs'] };
    if (k === 'stunting' || k === 'krskeluarga') return { key: 'krs-keluarga', ...NON_TABEL_SUBMENU_META['krs-keluarga'] };
    if (k === 'rekapitulasi' || k === 'rekapkeluarga') return { key: 'rekap-keluarga', ...NON_TABEL_SUBMENU_META['rekap-keluarga'] };
    if (k === 'bumil' || k === 'ibuhamil') return { key: 'ibu-hamil', ...NON_TABEL_SUBMENU_META['ibu-hamil'] };
    if (k === 'pascasalin') return { key: 'pascapersalinan', ...NON_TABEL_SUBMENU_META['pascapersalinan'] };
    return null;
  }

  function formatPeriodeLabel(p) {
    const s = String(p || '').trim();
    if (s === '1' || s === '2') return `Semester ${s}`;
    return s;
  }

  function extractTableFromFolderName(dirName) {
    if (!dirName) return '';
    const clean = String(dirName).trim().replace(/\s*\(\d+\)$/, '').trim();
    if (!clean) return '';

    // 1. Pola eksplisit kata "Tabel": misal "TABEL 5A", "Tabel5A", "01_Tabel_3C", "Tabel 17"
    const explicitMatch = clean.match(/(?:^|[^A-Za-z0-9])tabel\s*[-_.]?\s*(\d+[A-Za-z]*)(?:$|[^A-Za-z0-9])/i);
    if (explicitMatch) {
      return normalizeTableName(`Tabel${explicitMatch[1]}`);
    }

    // 2. Pola kode singkat angka+huruf di awal/berdiri sendiri: misal "5A", "5B", "3C", "5A - Januari"
    // Sengaja tidak mencocokkan angka murni seperti "05" (kode kab) atau "2026" (tahun)
    const codeMatch = clean.match(/^(\d{1,2}[A-Za-z])(?:\s*[-_(\[]|$)/i);
    if (codeMatch) {
      return normalizeTableName(`Tabel${codeMatch[1]}`);
    }

    // 3. Folder khusus halaman non-Tabel (Monitoring Verval KRS / KRS Keluarga)
    if (/monitoring[\s_-]*(?:verval[\s_-]*)?krs/i.test(clean)) {
      return 'Monitoring-KRS';
    }
    if (/krs[\s_-]*keluarga/i.test(clean)) {
      return 'KRS-Keluarga';
    }

    return '';
  }

  function getExpectedTableFromPath(fullPath) {
    if (!fullPath) return null;
    const parts = String(fullPath).split(/[/\\]/).filter(Boolean);
    const dirs = parts.slice(0, Math.max(0, parts.length - 1));
    for (let i = dirs.length - 1; i >= 0; i--) {
      const expectedTable = extractTableFromFolderName(dirs[i]);
      if (expectedTable) {
        return { expectedTable, folderSegment: dirs[i] };
      }
    }
    return null;
  }

  // ── 1. Init & Load Master Wilayah (KODE WILAYAH.json) ──
  async function loadMasterWilayah() {
    try {
      const resp = await fetch('KODE WILAYAH.json');
      if (!resp.ok) return;
      const data = await resp.json();

      masterKab.clear();
      masterKec.clear();
      masterDesa = [];
      masterDesaByFullCode.clear();
      masterDesaByNameKey.clear();
      masterDesaByKecDesa.clear();
      masterDesaByKabDesaCode.clear();
      masterKecByCode.clear();
      masterKecByName.clear();

      for (const item of data) {
        if (item['KODE PROVINSI'] === 11) {
          const kObj = item['NAMA KABUPATEN'];
          const kabName = typeof kObj === 'object' ? (kObj.KOTA || '') : String(kObj || '');
          const kCodeObj = item['KODE KABUPATEN'];
          const rawKabCode = typeof kCodeObj === 'object' ? (kCodeObj.KOTA || '') : String(kCodeObj || '');
          const kabCode = String(rawKabCode).padStart(2, '0');

          const rawKecCode = String(item['KODE KECAMATAN'] || '');
          const kecShortCode = rawKecCode.length === 6 ? rawKecCode.slice(2) : rawKecCode; // misal '0101'
          const kecName = (item['NAMA KECAMATAN'] || '').trim();

          const desaCode = String(item['KODE DESA'] || '').trim();
          const desaName = (item['NAMA DESA'] || '').trim();

          // 1. Indeks Kabupaten
          if (!masterKab.has(kabCode)) {
            masterKab.set(kabCode, {
              code: kabCode,
              name: kabName.trim(),
              kecs: new Map(),
              desas: []
            });
          }
          const kabEntry = masterKab.get(kabCode);

          // 2. Indeks Kecamatan
          if (!kabEntry.kecs.has(kecShortCode)) {
            const kecEntry = {
              code: kecShortCode,
              rawCode: rawKecCode,
              kabCode: kabCode,
              kabName: kabName.trim(),
              kecName: kecName,
              desas: []
            };
            kabEntry.kecs.set(kecShortCode, kecEntry);
            masterKec.set(kecShortCode, kecEntry);
            masterKecByCode.set(kecShortCode, kecEntry);
            if (rawKecCode) masterKecByCode.set(rawKecCode, kecEntry);
            masterKecByName.set(`${cleanKey(kabName)}_${cleanKey(kecName)}`, kecEntry);
          }
          const kecObj = kabEntry.kecs.get(kecShortCode);

          // 3. Indeks Desa
          if (desaName) {
            const kecSuffix = kecShortCode.slice(-2);
            const full8Code = `${kabCode}${kecSuffix}${desaCode}`; // e.g. 01012001
            const full6Code = `${kabCode}${desaCode}`;             // e.g. 012001
            const prov10Code = `11${full8Code}`;                   // e.g. 1101012001

            const desaObj = {
              fullCode: full8Code,
              kabCode: kabCode,
              kabName: kabName.trim(),
              kecCode: kecShortCode,
              kecName: kecName,
              desaCode: desaCode,
              desaName: desaName
            };

            masterDesa.push(desaObj);
            kabEntry.desas.push(desaObj);
            kecObj.desas.push(desaObj);

            masterDesaByFullCode.set(full8Code, desaObj);
            masterDesaByFullCode.set(full6Code, desaObj);
            masterDesaByFullCode.set(prov10Code, desaObj);

            const nameKeyFull = `${cleanKey(kabName)}_${cleanKey(kecName)}_${cleanKey(desaName)}`;
            masterDesaByNameKey.set(nameKeyFull, desaObj);

            const nameKeyKecDesa = `${cleanKey(kecName)}_${cleanKey(desaName)}`;
            masterDesaByKecDesa.set(nameKeyKecDesa, desaObj);

            const kabDesaKey = `${kabCode}_${desaCode}`;
            if (!masterDesaByKabDesaCode.has(kabDesaKey)) {
              masterDesaByKabDesaCode.set(kabDesaKey, desaObj);
            }
          }
        }
      }

      console.log(`[Audit] Master wilayah berhasil dimuat: ${masterKab.size} Kab/Kota, ${masterKec.size} Kecamatan, ${masterDesa.length} Desa.`);
      populateConfigDropdowns();
    } catch (e) {
      console.warn('[Audit] Gagal memuat KODE WILAYAH.json:', e);
    }
  }

  loadMasterWilayah();

  // Load URL Databases
  async function loadUrlDatabases() {
    try {
      const [bRes, tRes] = await Promise.all([
        fetch('url-bulanan.json'),
        fetch('url-tahunan.json')
      ]);
      if (bRes.ok) bulananUrls = await bRes.json();
      if (tRes.ok) tahunanUrls = await tRes.json();
    } catch (err) {
      console.warn('[Audit] Gagal memuat database URL:', err);
    }
  }

  loadUrlDatabases();

  // Helper encode hash URL aman
  function safeUrlHash(url) {
    try {
      return btoa(encodeURIComponent(url || '').replace(/%([0-9A-F]{2})/g, (match, p1) => {
        return String.fromCharCode('0x' + p1);
      }));
    } catch (e) {
      return (url || '').split('').reduce((a, b) => {
        a = ((a << 5) - a) + b.charCodeAt(0);
        return a & a;
      }, 0).toString();
    }
  }

  function findTableUrl(tableName, tipe = '', isTahunan = false) {
    const db = isTahunan ? tahunanUrls : bulananUrls;
    const cleanTable = (tableName || '').trim().toLowerCase();
    const cleanTipe = (tipe || '').trim().toLowerCase();

    // 0. Cek halaman non-Tabel (Monitoring KRS, KRS Keluarga, Rekap Keluarga, Catin, Ibu Hamil, Pascapersalinan, Baduta)
    const nonTabelMeta = getNonTabelMeta(cleanTipe) || getNonTabelMeta(cleanTable);
    if (nonTabelMeta) {
      const searchList = []
        .concat(Array.isArray(bulananUrls) ? bulananUrls : [])
        .concat(Array.isArray(tahunanUrls) ? tahunanUrls : []);
      const foundNonTabel = searchList.find(item =>
        String(item.id || '').trim().toLowerCase() === nonTabelMeta.urlId
      );
      if (foundNonTabel && foundNonTabel.url) return foundNonTabel.url;
      return nonTabelMeta.defaultUrl;
    }

    const getItemName = (item) => String(item.Nama || item.nama || '').trim().toLowerCase();
    const isTableMatch = (item) => {
      const nameStr = getItemName(item);
      const urlSlug = String(item.url || '').split('/').pop().trim().toLowerCase();
      return nameStr === cleanTable || urlSlug === cleanTable;
    };

    // 1. Coba cari match persis Nama/slug dan tipe (misal dallap atau yankb)
    if (cleanTipe && Array.isArray(db)) {
      const matchWithTipe = db.find(item => {
        const nameMatch = isTableMatch(item);
        const itemId = (item.id || '').toLowerCase();
        const itemUrl = (item.url || '').toLowerCase();
        let urlMatch = itemUrl.includes(cleanTipe) || itemId === cleanTipe;
        if (cleanTipe === 'yankb' || cleanTipe === 'yan' || cleanTipe === 'yan-kb' || cleanTipe === 'yan_kb') {
          urlMatch = itemUrl.includes('yankb') || itemId === 'yan-kb' || itemId === 'yankb';
        }
        return nameMatch && urlMatch;
      });
      if (matchWithTipe && matchWithTipe.url) return matchWithTipe.url;
    }

    // 2. Coba cari match persis Nama/slug di db
    if (Array.isArray(db)) {
      const matchName = db.find(item => isTableMatch(item));
      if (matchName && matchName.url) return matchName.url;
    }

    // 3. Fallback di db seberang
    const otherDb = isTahunan ? bulananUrls : tahunanUrls;
    if (Array.isArray(otherDb)) {
      const matchOther = otherDb.find(item => {
        const nameMatch = isTableMatch(item);
        if (cleanTipe) {
          const itemId = (item.id || '').toLowerCase();
          const itemUrl = (item.url || '').toLowerCase();
          let urlMatch = itemUrl.includes(cleanTipe) || itemId === cleanTipe;
          if (cleanTipe === 'yankb' || cleanTipe === 'yan' || cleanTipe === 'yan-kb' || cleanTipe === 'yan_kb') {
            urlMatch = itemUrl.includes('yankb') || itemId === 'yan-kb' || itemId === 'yankb';
          }
          return nameMatch && urlMatch;
        }
        return nameMatch;
      });
      if (matchOther && matchOther.url) return matchOther.url;
    }

    // 4. Default fallback SIGA URL
    if (cleanTipe === 'yankb' || cleanTipe === 'yan' || cleanTipe === 'yan-kb' || cleanTipe === 'yan_kb') {
      return isTahunan
        ? `https://newsiga-siga.kemendukbangga.go.id/#/yankbDetail/YanKB-Tahunan-Kec/${tableName}`
        : `https://newsiga-siga.kemendukbangga.go.id/#/yankbDetail/YanKB-Bulanan-Kec/${tableName}`;
    }
    return isTahunan
      ? `https://newsiga-siga.kemendukbangga.go.id/#/dallapDetail/Dallap-Tahunan/${tableName}`
      : `https://newsiga-siga.kemendukbangga.go.id/#/dallapDetail/Dallap-Bulanan/${tableName}`;
  }

  // ── 2. Populate Dropdowns & Manage Config UI ─────────────
  function populateConfigDropdowns() {
    const sortedKabs = Array.from(masterKab.values()).sort((a, b) => a.code.localeCompare(b.code));

    // 1. Config Kabupaten
    configKabSelect.innerHTML = '<option value="">-- [Otomatis Deteksi dari Folder / File] --</option>' +
      sortedKabs.map(k => `<option value="${k.code}">[${k.code}] ${k.name} (${k.kecs.size} Kec, ${k.desas.length} Desa)</option>`).join('');

    // 2. Quick Kabupaten (Dashboard)
    quickKabSelect.innerHTML = sortedKabs.map(k => `<option value="${k.code}">[${k.code}] ${k.name}</option>`).join('');

    updateKecDropdowns();
  }

  function updateKecDropdowns() {
    const currentKabCode = configKabSelect.value;
    if (currentKabCode && masterKab.has(currentKabCode)) {
      const kab = masterKab.get(currentKabCode);
      const sortedKecs = Array.from(kab.kecs.values()).sort((a, b) => a.code.localeCompare(b.code));
      configKecSelect.innerHTML = '<option value="">-- Semua Kecamatan di Kabupaten Ini --</option>' +
        sortedKecs.map(kc => `<option value="${kc.code}">[${kc.code}] ${kc.kecName} (${kc.desas.length} Desa)</option>`).join('');
    } else {
      configKecSelect.innerHTML = '<option value="">-- Pilih Kabupaten Terlebih Dahulu --</option>';
    }

    // Quick Kec (Dashboard)
    const quickKabCode = quickKabSelect.value;
    if (quickKabCode && masterKab.has(quickKabCode)) {
      const kab = masterKab.get(quickKabCode);
      const sortedKecs = Array.from(kab.kecs.values()).sort((a, b) => a.code.localeCompare(b.code));
      quickKecSelect.innerHTML = '<option value="">Semua Kecamatan</option>' +
        sortedKecs.map(kc => `<option value="${kc.code}">[${kc.code}] ${kc.kecName}</option>`).join('');
    }
  }

  // Sync dropdown visibility inside Pengaturan Lanjutan
  function syncManualTargetFields() {
    const scopeVal = configManualScope ? configManualScope.value : 'auto';
    const needsKab = (scopeVal === 'desa_kab' || scopeVal === 'desa_kec' || scopeVal === 'kec_kab');
    if (configKabCol) configKabCol.style.display = needsKab ? 'block' : 'none';
    if (configKecCol) configKecCol.style.display = (scopeVal === 'desa_kec') ? 'block' : 'none';
  }

  configManualScope?.addEventListener('change', () => {
    auditScope = configManualScope.value;
    syncManualTargetFields();
  });

  configKabSelect.addEventListener('change', () => {
    configKab = configKabSelect.value;
    updateKecDropdowns();
  });

  configKecSelect.addEventListener('change', () => {
    configKec = configKecSelect.value;
  });

  configFolderModeSelect?.addEventListener('change', (e) => {
    folderMode = e.target.value;
  });

  configExpectedTablesSelect?.addEventListener('change', (e) => {
    expectedTablesMode = e.target.value;
    if (customTablesWrap) {
      customTablesWrap.style.display = expectedTablesMode === 'custom' ? 'block' : 'none';
    }
  });

  inputCustomTables?.addEventListener('input', (e) => {
    customTables = e.target.value.trim();
  });

  configTreatZeroKbMissing?.addEventListener('change', (e) => {
    treatZeroKbAsMissing = e.target.checked;
  });

  configSizeThreshold?.addEventListener('change', (e) => {
    zeroKbThreshold = Number(e.target.value) || 0;
    if (dashboardSizeThreshold) dashboardSizeThreshold.value = String(zeroKbThreshold);
  });

  dashboardSizeThreshold?.addEventListener('change', (e) => {
    zeroKbThreshold = Number(e.target.value) || 0;
    if (configSizeThreshold) configSizeThreshold.value = String(zeroKbThreshold);
    if (rawSpreadsheetFiles.length > 0) {
      evaluateAudit();
    }
  });

  cardTotalFilesStat?.addEventListener('click', () => {
    if (sectionDuplicates && sectionDuplicates.style.display !== 'none') {
      sectionDuplicates.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (duplicateExcessFiles.length === 0) {
      showToast('Tidak ada file duplikat — setiap wilayah & tabel hanya memiliki 1 file unik!', 'success');
    }
  });

  cardTablesStat?.addEventListener('click', () => {
    if (sectionIntruderFiles && sectionIntruderFiles.style.display !== 'none') {
      sectionIntruderFiles.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (intruderFiles.length === 0) {
      showToast('Tidak ada file penyusup — semua file sesuai dengan folder tabelnya!', 'success');
    }
  });

  cardZeroKbStat?.addEventListener('click', () => {
    if (sectionZeroKb && sectionZeroKb.style.display !== 'none') {
      sectionZeroKb.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (zeroKbFiles.length === 0) {
      showToast('Tidak ada file 0 KB yang ditemukan — semua file sehat!', 'success');
    }
  });

  // Quick Dashboard Scope Controls
  function syncQuickDropdownVisibility(scopeVal) {
    const needsKab = (scopeVal === 'desa_kab' || scopeVal === 'desa_kec' || scopeVal === 'kec_kab');
    if (quickKabSelect) quickKabSelect.style.display = needsKab ? 'inline-block' : 'none';
    if (quickKecSelect) quickKecSelect.style.display = (scopeVal === 'desa_kec') ? 'inline-block' : 'none';
  }

  quickScopeSelect.addEventListener('change', (e) => {
    syncQuickDropdownVisibility(e.target.value);
  });

  quickKabSelect.addEventListener('change', () => {
    updateKecDropdowns();
  });

  btnApplyQuickScope.addEventListener('click', async () => {
    if (rawSpreadsheetFiles.length === 0) return;
    auditScope = quickScopeSelect.value;
    configKab = quickKabSelect.value;
    configKec = quickKecSelect.value;

    showLoadingState('Menghitung ulang hasil audit...', 'Menerapkan tampilan yang dipilih...');
    await new Promise(r => setTimeout(r, 60));
    evaluateAudit();
  });

  btnReconfig.addEventListener('click', () => {
    showDropzoneState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ── 3. File Processing, Multi-Folder & Drag-Drop ────────
  async function traverseDirHandle(dirHandle, path, rootHandle, outFiles) {
    for await (const [childName, handle] of dirHandle.entries()) {
      if (handle.kind === 'file') {
        try {
          const file = await handle.getFile();
          file.customRelativePath = path + childName;
          file.parentDirHandle = dirHandle;
          file.rootDirHandle = rootHandle;
          file.fileHandleName = childName;
          outFiles.push(file);
        } catch (e) {
          console.warn('[Audit] Gagal membaca file handle:', path + childName, e);
        }
      } else if (handle.kind === 'directory') {
        await traverseDirHandle(handle, path + childName + '/', rootHandle, outFiles);
      }
    }
  }

  async function pickFolderWithWriteAccess(append = false) {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        showLoadingState(
          append ? 'Menambahkan folder ke audit...' : 'Membaca folder...',
          `Menelusuri seluruh isi folder ${dirHandle.name}...`
        );
        const files = [];
        await traverseDirHandle(dirHandle, dirHandle.name + '/', dirHandle, files);
        if (files.length === 0) {
          showToast('Tidak ada file di dalam folder tersebut.', 'info');
          if (append) showDashboardState();
          else showDropzoneState();
          return;
        }
        await handleSelectedFiles(files, { append });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return; // User batal memilih folder
        console.warn('[Audit] Fallback ke input webkitdirectory:', err);
      }
    }

    if (append && folderAppendInput) folderAppendInput.click();
    else folderInput.click();
  }

  btnChooseFolder.addEventListener('click', () => pickFolderWithWriteAccess(false));
  btnReselectFolder.addEventListener('click', () => pickFolderWithWriteAccess(false));
  btnAppendFolder?.addEventListener('click', () => pickFolderWithWriteAccess(true));
  btnBarAppendFolder?.addEventListener('click', () => pickFolderWithWriteAccess(true));

  folderInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    folderInput.value = '';
    if (files.length === 0) return;
    await handleSelectedFiles(files, { append: false });
  });

  folderAppendInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    folderAppendInput.value = '';
    if (files.length === 0) return;
    await handleSelectedFiles(files, { append: true });
  });

  ['dragenter', 'dragover'].forEach(name => {
    dropzone.addEventListener(name, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(name => {
    dropzone.addEventListener(name, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-over');
    });
  });

  dropzone.addEventListener('drop', async (e) => {
    const items = e.dataTransfer.items;
    if (!items || items.length === 0) return;

    // Tangkap entry & FileSystemHandle SECARA SINKRON sebelum event drop selesai
    const capturedItems = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      const handlePromise = (typeof item.getAsFileSystemHandle === 'function')
        ? item.getAsFileSystemHandle().catch(() => null)
        : Promise.resolve(null);
      capturedItems.push({ entry, handlePromise });
    }

    showLoadingState('Membaca folder...', 'Menelusuri seluruh folder dan subfolder...');
    try {
      const files = await getFilesFromCapturedItems(capturedItems);
      if (files.length === 0) {
        showToast('Tidak ada file Excel (.xlsx / .xls / .csv) yang ditemukan di folder ini.', 'info');
        showDropzoneState();
        return;
      }
      await handleSelectedFiles(files, { append: false });
    } catch (err) {
      console.error('Error membaca drop folder:', err);
      showToast('Gagal membaca folder: ' + err.message, 'danger');
      showDropzoneState();
    }
  });

  async function getFilesFromCapturedItems(capturedItems) {
    const files = [];

    async function traverseEntry(entry, path = '') {
      if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        file.customRelativePath = path + file.name;
        files.push(file);
      } else if (entry.isDirectory) {
        const dirReader = entry.createReader();
        const readBatch = () => new Promise((resolve, reject) => dirReader.readEntries(resolve, reject));
        let entries;
        do {
          entries = await readBatch();
          for (const child of entries) {
            await traverseEntry(child, path + entry.name + '/');
          }
        } while (entries && entries.length > 0);
      }
    }

    for (const ci of capturedItems) {
      let handledByFSA = false;
      try {
        const handle = await ci.handlePromise;
        if (handle) {
          if (handle.kind === 'directory') {
            await traverseDirHandle(handle, handle.name + '/', handle, files);
            handledByFSA = true;
          } else if (handle.kind === 'file') {
            const file = await handle.getFile();
            file.customRelativePath = handle.name;
            files.push(file);
            handledByFSA = true;
          }
        }
      } catch (e) {
        console.warn('[Audit] Fallback ke webkitGetAsEntry:', e);
      }

      if (!handledByFSA && ci.entry) {
        await traverseEntry(ci.entry);
      }
    }

    return files;
  }

  function showLoadingState(title, detail) {
    dropzoneSection.style.display = 'none';
    dashboardSection.style.display = 'none';
    loadingSection.style.display = 'flex';
    loadingTitle.textContent = title;
    loadingDetail.textContent = detail;
    loadingFill.style.width = '35%';
  }

  function showDropzoneState() {
    loadingSection.style.display = 'none';
    dashboardSection.style.display = 'none';
    dropzoneSection.style.display = 'flex';
    if (btnContentAuditStatus) btnContentAuditStatus.style.display = 'none';
    if (btnAppendFolder) btnAppendFolder.style.display = 'none';
    btnReselectFolder.style.display = 'none';
    btnReconfig.style.display = 'none';
    btnCopySummary.style.display = 'none';
    btnExportCsv.style.display = 'none';
  }

  function showDashboardState() {
    loadingSection.style.display = 'none';
    dropzoneSection.style.display = 'none';
    dashboardSection.style.display = 'block';
    if (btnContentAuditStatus) btnContentAuditStatus.style.display = 'inline-flex';
    if (btnAppendFolder) btnAppendFolder.style.display = 'inline-flex';
    btnReselectFolder.style.display = 'inline-flex';
    btnReconfig.style.display = 'inline-flex';
    btnCopySummary.style.display = 'inline-flex';
    btnExportCsv.style.display = 'inline-flex';
  }

  function rebuildScannedFoldersSummary() {
    const folderCountMap = new Map();
    for (const f of rawSpreadsheetFiles) {
      const p = f.customRelativePath || f.webkitRelativePath || f.name;
      const rootName = p.includes('/') ? p.split('/')[0] : 'Folder Pilihan';
      folderCountMap.set(rootName, (folderCountMap.get(rootName) || 0) + 1);
    }

    scannedFolders = Array.from(folderCountMap.entries()).map(([name, count]) => ({ name, count }));

    if (scannedFolders.length === 1) {
      folderName = scannedFolders[0].name;
    } else if (scannedFolders.length > 1) {
      folderName = `${scannedFolders.length} Folder (${scannedFolders.slice(0, 2).map(s => s.name).join(', ')}${scannedFolders.length > 2 ? ', ...' : ''})`;
    } else {
      folderName = 'Folder Pilihan';
    }

    if (scannedFoldersBar && scannedFoldersList) {
      if (scannedFolders.length > 0) {
        scannedFoldersBar.style.display = 'flex';
        scannedFoldersList.innerHTML = `<span style="font-size:12px; font-weight:700; color:var(--text-secondary);">📂 Folder Dipindai (${scannedFolders.length}):</span>` +
          scannedFolders.map(sf =>
            `<span class="folder-chip"><span>📁 ${escapeHtml(sf.name)}</span><span class="folder-chip-count">${sf.count.toLocaleString('id-ID')} file</span></span>`
          ).join('');
      } else {
        scannedFoldersBar.style.display = 'none';
      }
    }
  }

  async function handleSelectedFiles(files, { append = false } = {}) {
    showLoadingState(
      append ? 'Menambahkan folder ke audit...' : 'Sedang memindai file...',
      `Memeriksa ${files.length.toLocaleString('id-ID')} file...`
    );
    await new Promise(r => setTimeout(r, 60));

    // Filter spreadsheet (tetap menerima file 0 byte!)
    const validSpreadsheetFiles = files.filter(f => {
      const name = f.name || '';
      return !name.startsWith('.') &&
             !name.startsWith('~$') &&
             /\.(xlsx|xls|csv)$/i.test(name);
    });

    if (validSpreadsheetFiles.length === 0) {
      showToast('Tidak ada file Excel (.xlsx / .xls / .csv) yang valid di folder ini.', 'info');
      if (!append) showDropzoneState();
      else showDashboardState();
      return;
    }

    if (append && rawSpreadsheetFiles.length > 0) {
      const existingPaths = new Set(
        rawSpreadsheetFiles.map(f => f.customRelativePath || f.webkitRelativePath || f.name)
      );
      let addedCount = 0;
      for (const f of validSpreadsheetFiles) {
        const key = f.customRelativePath || f.webkitRelativePath || f.name;
        if (!existingPaths.has(key)) {
          existingPaths.add(key);
          rawSpreadsheetFiles.push(f);
          addedCount++;
        }
      }
      if (addedCount === 0) {
        showToast('Semua file dari folder tersebut sudah ada di sesi audit saat ini.', 'info');
        showDashboardState();
        return;
      }
    } else {
      rawSpreadsheetFiles = validSpreadsheetFiles;
    }

    rebuildScannedFoldersSummary();
    evaluateAudit();
  }

  // ── 4. Smart SIGA File Name Parser ──────────────────────
  function parseSigaFileName(fileName, fullPath = '') {
    // Bersihkan ekstensi dan suffix duplikasi Chrome seperti " (1)", " (2)"
    const baseNameRaw = fileName.replace(/\.[^.]+$/, '');
    const baseName = baseNameRaw.replace(/\s*\(\d+\)$/, '').trim();

    const pathParts = fullPath.split(/[/\\]/);
    const parentDir = pathParts.length >= 2 ? pathParts[pathParts.length - 2] : '';
    const grandParentDir = pathParts.length >= 3 ? pathParts[pathParts.length - 3] : '';

    // 1. Deteksi & Normalisasi Nama Tabel (misal "Tabel1", "Tabel 1", "TABEL 1" -> "Tabel1")
    let tableName = '';
    const tableSuffixMatch = baseName.match(/-(Tabel\s*[0-9A-Za-z_]+)$/i);
    if (tableSuffixMatch) {
      tableName = normalizeTableName(tableSuffixMatch[1]);
    } else if (/^Tabel/i.test(parentDir)) {
      tableName = normalizeTableName(parentDir);
    } else if (/^Tabel/i.test(grandParentDir)) {
      tableName = normalizeTableName(grandParentDir);
    } else {
      for (let i = pathParts.length - 1; i >= 0; i--) {
        if (/^Tabel/i.test(pathParts[i])) {
          tableName = normalizeTableName(pathParts[i]);
          break;
        }
      }
    }

    // Nama inti tanpa suffix tabel
    const nameCore = tableSuffixMatch ? baseName.slice(0, tableSuffixMatch.index) : baseName;
    const parts = nameCore.split('-');

    // Deteksi Kode Wilayah di Token Pertama
    let locationCode = '';
    let startIdx = 0;
    if (parts.length > 0 && /^\d+$/.test(parts[0])) {
      locationCode = parts[0];
      startIdx = 1;
    }

    // Periode & Tahun
    let periode = '';
    let tahun = '';
    let currentIdx = startIdx;

    const bulanList = [
      'januari', 'februari', 'maret', 'april', 'mei', 'juni',
      'juli', 'agustus', 'september', 'oktober', 'november', 'desember'
    ];

    if (currentIdx < parts.length && bulanList.includes(parts[currentIdx].toLowerCase())) {
      periode = parts[currentIdx];
      currentIdx++;
      if (currentIdx < parts.length && /^\d{4}$/.test(parts[currentIdx])) {
        tahun = parts[currentIdx];
        currentIdx++;
      }
    } else if (
      currentIdx < parts.length &&
      /^(?:[12]|semester[_\s]?[12])$/i.test(parts[currentIdx]) &&
      currentIdx + 1 < parts.length &&
      /^\d{4}$/.test(parts[currentIdx + 1])
    ) {
      const semMatch = parts[currentIdx].match(/([12])$/);
      periode = semMatch ? semMatch[1] : parts[currentIdx];
      tahun = parts[currentIdx + 1];
      currentIdx += 2;
    } else if (currentIdx < parts.length && /^\d{4}$/.test(parts[currentIdx])) {
      periode = parts[currentIdx];
      tahun = parts[currentIdx];
      currentIdx++;
    }

    // Kabupaten
    let kab = '';
    if (currentIdx < parts.length) {
      kab = parts[currentIdx];
      currentIdx++;
    }

    // Tipe Submenu (dallap, yankb, pelayanan, elsimil, kbs, bkb, monitoring-krs, krs-keluarga, dll)
    let tipe = '';
    if (currentIdx < parts.length) {
      const curToken = parts[currentIdx].toLowerCase();
      const nextToken = (currentIdx + 1 < parts.length) ? parts[currentIdx + 1].toLowerCase() : '';

      // Kasus 'yan-kb': terpecah jadi 'yan' dan 'kb' karena pemisah '-' pada nama file
      if (curToken === 'yan' && nextToken === 'kb') {
        tipe = 'yankb';
        currentIdx += 2; // Lewati kedua token 'yan' dan 'kb'
      } else if (curToken === 'monitoring' && nextToken === 'krs') {
        tipe = 'monitoring-krs';
        currentIdx += 2;
      } else if (curToken === 'krs' && nextToken === 'keluarga') {
        tipe = 'krs-keluarga';
        currentIdx += 2;
      } else if (curToken === 'rekap' && nextToken === 'keluarga') {
        tipe = 'rekap-keluarga';
        currentIdx += 2;
      } else if (curToken === 'ibu' && nextToken === 'hamil') {
        tipe = 'ibu-hamil';
        currentIdx += 2;
      } else if (curToken === 'pendaftaran' && nextToken === 'elsimil') {
        tipe = 'pendaftaran-elsimil';
        currentIdx += 2;
      } else if (curToken === 'yan' || curToken === 'yankb' || curToken === 'yan_kb' || curToken === 'yan-kb') {
        // Kasus 'yan' yang terpotong dari retry lama atau file dengan label 'yankb'
        tipe = 'yankb';
        currentIdx++;
      } else if (curToken === 'monitoring_krs' || curToken === 'monitoringkrs' || curToken === 'monitoring-krs') {
        tipe = 'monitoring-krs';
        currentIdx++;
      } else if (curToken === 'krs_keluarga' || curToken === 'krskeluarga' || curToken === 'krs-keluarga') {
        tipe = 'krs-keluarga';
        currentIdx++;
      } else if (curToken === 'rekap_keluarga' || curToken === 'rekapkeluarga' || curToken === 'rekap-keluarga') {
        tipe = 'rekap-keluarga';
        currentIdx++;
      } else if (curToken === 'ibu_hamil' || curToken === 'ibuhamil' || curToken === 'ibu-hamil') {
        tipe = 'ibu-hamil';
        currentIdx++;
      } else if (['dallap', 'pelayanan', 'elsimil', 'kbs', 'bkb', 'catin', 'pascapersalinan', 'baduta', 'pendaftaran-elsimil'].includes(curToken)) {
        tipe = curToken;
        currentIdx++;
      }
    }
    if (!tipe && /monitoring[-_\s]*(?:verval[-_\s]*)?krs/i.test(`${baseName} ${fullPath}`)) {
      tipe = 'monitoring-krs';
    }
    if (!tipe) {
      tipe = 'dallap';
    }

    const nonTabelMeta = getNonTabelMeta(tipe);
    if (!tableSuffixMatch && nonTabelMeta) {
      tableName = nonTabelMeta.tableLabel;
    }

    // Jenis Laporan (rekap / detail)
    let jenisLaporan = '';
    if (currentIdx < parts.length && ['rekap', 'detail'].includes(parts[currentIdx].toLowerCase())) {
      jenisLaporan = parts[currentIdx];
      currentIdx++;
    }

    // Sasaran (catin, baduta, bumil, pascapersalin)
    let sasaran = '';
    if (currentIdx < parts.length && ['catin', 'baduta', 'bumil', 'pascapersalin'].includes(parts[currentIdx].toLowerCase())) {
      sasaran = parts[currentIdx];
      currentIdx++;
    }

    // Sisa token: bisa kec saja, atau kec + desa (untuk non-Tabel ada nama file asli SIGA di ujung kanan)
    const remaining = parts.slice(currentIdx);
    const fullRemainingStr = remaining.join('-');

    let kec = '';
    let desa = '';

    if (!tableSuffixMatch && nonTabelMeta) {
      // Pada halaman non-Tabel (Monitoring KRS, KRS Keluarga, dll), token paling kanan adalah nama file asli SIGA (misal Monitoring_KRS).
      // Cari prefix token remaining yang cocok dengan Master Kecamatan agar nama file asli tidak dianggap sebagai Kecamatan/Desa.
      let matchedKecLen = 0;
      const kabKeyPrefix = cleanKey(kab);
      for (let len = remaining.length; len >= 1; len--) {
        const candStr = remaining.slice(0, len).join('-');
        const candKey = cleanKey(candStr);
        if (!candKey) continue;
        const foundKc = kabKeyPrefix
          ? masterKecByName.get(`${kabKeyPrefix}_${candKey}`)
          : Array.from(masterKec.values()).find(kc => cleanKey(kc.kecName) === candKey);
        if (foundKc) {
          kec = candStr;
          matchedKecLen = len;
          break;
        }
      }

      if (matchedKecLen > 0) {
        const leftover = remaining.slice(matchedKecLen);
        if (leftover.length > 0) {
          let matchedDesaLen = 0;
          for (let dLen = leftover.length; dLen >= 1; dLen--) {
            const dCand = leftover.slice(0, dLen).join('-');
            const dClean = dCand.replace(/^\d+[-_ ]*/, '');
            const dKey = cleanKey(dClean);
            if (!dKey) continue;
            const foundD = (kabKeyPrefix && masterDesaByNameKey.get(`${kabKeyPrefix}_${cleanKey(kec)}_${dKey}`)) ||
                           masterDesaByKecDesa.get(`${cleanKey(kec)}_${dKey}`);
            if (foundD) {
              desa = dCand;
              matchedDesaLen = dLen;
              break;
            }
          }
          if (matchedDesaLen === 0 && (locationCode.length >= 6 || /^\d{4}/.test(leftover[0]))) {
            desa = leftover[0];
          }
        }
      } else if (locationCode.length >= 6 && masterDesaByFullCode.get(locationCode)) {
        kec = '';
        desa = '';
      } else if (locationCode.length === 4 && masterKecByCode.get(locationCode)) {
        kec = '';
        desa = '';
      } else if (locationCode.length === 2 && masterKab.get(locationCode)) {
        kec = '';
        desa = '';
      } else if (remaining.length >= 2) {
        kec = remaining[0];
        const potentialDesa = remaining.slice(1).join('-');
        const cleanPotDesa = potentialDesa.replace(/^\d+[-_ ]*/, '');
        const matchedDesaTest = masterDesaByNameKey.get(`${cleanKey(kab)}_${cleanKey(kec)}_${cleanKey(cleanPotDesa)}`);
        if (matchedDesaTest || /^\d{4}/.test(potentialDesa) || locationCode.length >= 6) {
          desa = potentialDesa;
        }
      }
    } else {
      // Cek apakah fullRemainingStr cocok dengan nama kecamatan di kab ini (misal LAWE_SIGALA-GALA, GRONG-GRONG, TANGAN-TANGAN, TIRO-TRUSEB)
      const matchedKecByFullRemaining = masterKecByName.get(`${cleanKey(kab)}_${cleanKey(fullRemainingStr)}`);

      if (matchedKecByFullRemaining || remaining.length === 1) {
        kec = fullRemainingStr;
        desa = '';
      } else if (remaining.length >= 2) {
        const potentialKec = remaining[0];
        const potentialDesa = remaining.slice(1).join('-');
        const cleanPotDesa = potentialDesa.replace(/^\d+[-_ ]*/, '');

        const matchedDesaTest = masterDesaByNameKey.get(`${cleanKey(kab)}_${cleanKey(potentialKec)}_${cleanKey(cleanPotDesa)}`);
        const hasDesaPrefix = /^\d{4}/.test(potentialDesa);

        // Hanya anggap desa jika benar-benar cocok master desa, atau diawali 4-digit kode desa, atau locationCode 8 digit
        if (matchedDesaTest || hasDesaPrefix || locationCode.length >= 6) {
          kec = potentialKec;
          desa = potentialDesa;
        } else {
          // Fallback: kecamatan dengan tanda hubung
          kec = fullRemainingStr;
          desa = '';
        }
      }
    }

    // Fallback info dari seluruh nama folder leluhur (mendukung struktur Kab/Kec/Desa/file.xlsx)
    const dirSegments = pathParts.slice(0, Math.max(0, pathParts.length - 1)).filter(Boolean);
    const stripFolderCode = (s) => String(s || '').replace(/^\d+\s*[-_.]+\s*/, '').trim();

    if (!kab) {
      for (let i = dirSegments.length - 1; i >= 0; i--) {
        const seg = dirSegments[i];
        if (/^Tabel/i.test(seg)) continue;
        const segClean = cleanKey(stripFolderCode(seg));
        const foundKab = Array.from(masterKab.values()).find(k => cleanKey(k.name) === segClean);
        if (foundKab) {
          kab = foundKab.name;
          break;
        }
      }
      if (!kab) {
        if (parentDir && !/^Tabel/i.test(parentDir)) kab = stripFolderCode(parentDir);
        else if (grandParentDir && !/^Tabel/i.test(grandParentDir)) kab = stripFolderCode(grandParentDir);
      }
    }

    if (!kec && dirSegments.length > 0) {
      for (let i = dirSegments.length - 1; i >= 0; i--) {
        const segClean = cleanKey(stripFolderCode(dirSegments[i]));
        if (!segClean || /^TABEL/.test(segClean)) continue;
        const foundKec = kab
          ? masterKecByName.get(`${cleanKey(kab)}_${segClean}`)
          : Array.from(masterKec.values()).find(kc => cleanKey(kc.kecName) === segClean);
        if (foundKec) {
          kec = foundKec.kecName;
          if (!kab) kab = foundKec.kabName;
          break;
        }
      }
    }

    if (!desa && kec && dirSegments.length > 0) {
      for (let i = dirSegments.length - 1; i >= 0; i--) {
        const segClean = cleanKey(stripFolderCode(dirSegments[i]));
        if (!segClean || /^TABEL/.test(segClean)) continue;
        const foundDesa = (kab && masterDesaByNameKey.get(`${cleanKey(kab)}_${cleanKey(kec)}_${segClean}`)) ||
                          masterDesaByKecDesa.get(`${cleanKey(kec)}_${segClean}`);
        if (foundDesa) {
          desa = foundDesa.desaName;
          break;
        }
      }
    }

    // Deteksi apakah file ini adalah tingkat Desa, Kecamatan, atau Kabupaten
    let matchedDesa = null;
    let matchedKec = null;
    let matchedKab = null;

    // A. Coba cocokkan Desa (hanya jika ada indikasi nama desa atau kode 6-8 digit)
    if (desa) {
      const cleanDesaName = desa.replace(/^\d+[-_ ]*/, '');
      matchedDesa = masterDesaByNameKey.get(`${cleanKey(kab)}_${cleanKey(kec)}_${cleanKey(cleanDesaName)}`) ||
                    masterDesaByFullCode.get(locationCode) ||
                    masterDesaByKecDesa.get(`${cleanKey(kec)}_${cleanKey(cleanDesaName)}`);
    } else if (locationCode.length >= 6) {
      matchedDesa = masterDesaByFullCode.get(locationCode);
    }

    // B. Coba cocokkan Kecamatan
    if (!matchedDesa) {
      if (locationCode.length === 4 || locationCode.length === 6) {
        matchedKec = masterKecByCode.get(locationCode) || masterKecByCode.get(locationCode.slice(2));
      }
      if (!matchedKec && kec) {
        matchedKec = masterKecByName.get(`${cleanKey(kab)}_${cleanKey(kec)}`);
      }
    }

    // C. Coba cocokkan Kabupaten
    if (!matchedDesa && !matchedKec) {
      const normKabCode = locationCode.length === 2 ? locationCode : '';
      matchedKab = masterKab.get(normKabCode) || Array.from(masterKab.values()).find(k => cleanKey(k.name) === cleanKey(kab));
    }

    let fileLevel = 'kec';
    if (matchedDesa || (desa && locationCode.length >= 6)) {
      fileLevel = 'desa';
    } else if (matchedKab || (!kec && !desa && locationCode.length === 2)) {
      fileLevel = 'kab';
    } else {
      fileLevel = 'kec';
    }

    return {
      fileName,
      fullPath,
      tableName: tableName || 'Lainnya',
      fileOwnTableName: tableSuffixMatch ? normalizeTableName(tableSuffixMatch[1]) : (nonTabelMeta ? nonTabelMeta.tableLabel : ''),
      locationCode,
      periode,
      tahun,
      kab: matchedDesa?.kabName || matchedKec?.kabName || matchedKab?.name || kab,
      kabCode: matchedDesa?.kabCode || matchedKec?.kabCode || matchedKab?.code || (locationCode.length >= 2 ? locationCode.slice(0, 2) : ''),
      kec: matchedDesa?.kecName || matchedKec?.kecName || kec,
      kecCode: matchedDesa?.kecCode || matchedKec?.code || '',
      desa: matchedDesa?.desaName || desa.replace(/^\d+[-_ ]*/, '') || desa,
      desaCode: matchedDesa?.desaCode || (desa.match(/^(\d+)/) ? desa.match(/^(\d+)/)[1] : ''),
      tipe: tipe || 'dallap',
      jenisLaporan,
      sasaran,
      fileLevel,
      matchedDesa,
      matchedKec,
      matchedKab
    };
  }

  function getParsedEntitySignature(pf) {
    const tbl = normalizeTableName(pf.tableName || '') || 'Lainnya';
    if (pf.fileLevel === 'desa' && (pf.matchedDesa || (pf.kabCode && pf.kecCode && pf.desaCode))) {
      const kabC = pf.matchedDesa?.kabCode || pf.kabCode;
      const kecC = pf.matchedDesa?.kecCode || pf.kecCode;
      const desaC = pf.matchedDesa?.desaCode || pf.desaCode;
      return `DESA|${kabC}|${kecC}|${desaC}|${tbl}`;
    }
    if (pf.fileLevel === 'kec' && (pf.matchedKec || (pf.kabCode && pf.kecCode))) {
      const kabC = pf.matchedKec?.kabCode || pf.kabCode;
      const kecC = pf.matchedKec?.code || pf.kecCode;
      return `KEC|${kabC}|${kecC}|${tbl}`;
    }
    if (pf.fileLevel === 'kab' && (pf.matchedKab || pf.kabCode)) {
      const kabC = pf.matchedKab?.code || pf.kabCode;
      return `KAB|${kabC}|${tbl}`;
    }
    const cleanBase = cleanKey((pf.fileName || '').replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, ''));
    return `FILE|${cleanBase}|${tbl}`;
  }

  // ── 5. Evaluation & Aggregation Engine ───────────────────
  function getDuplicateGroupKey(pf) {
    const tbl = normalizeTableName(pf.tableName || '') || 'Lainnya';
    return `${pf.fileLevel}|${pf.kabCode || cleanKey(pf.kab)}|${pf.kecCode || cleanKey(pf.kec)}|${pf.desaCode || cleanKey(pf.desa)}|${tbl}|${pf.periode || ''}|${pf.tahun || ''}|${pf.tipe || ''}`;
  }

  function evaluateAudit() {
    loadingFill.style.width = '60%';
    loadingDetail.textContent = `Mengurai ${rawSpreadsheetFiles.length.toLocaleString('id-ID')} file & memeriksa ukuran file...`;

    parsedFiles = [];
    zeroKbFiles = [];
    duplicateGroups = [];
    duplicateExcessFiles = [];
    intruderFiles = [];
    detectedPeriode = '';
    detectedTahun = '';
    detectedTipe = '';
    detectedJenisLaporan = '';
    detectedSasaran = '';
    totalZeroKbInEntities = 0;

    const tableSet = new Set();
    const detectedKabs = new Map();
    const healthySignatures = new Set();
    const dupBucketMap = new Map();
    let desaFilesCount = 0;
    let kecFilesCount = 0;
    let kabFilesCount = 0;

    for (const f of rawSpreadsheetFiles) {
      const p = f.customRelativePath || f.webkitRelativePath || f.name;
      const parsed = parseSigaFileName(f.name, p);
      const fileSize = typeof f.size === 'number' ? f.size : 0;
      parsed.file = f;
      parsed.size = fileSize;
      parsed.isZeroKb = fileSize <= zeroKbThreshold;
      parsed.rootFolder = p.includes('/') ? p.split('/')[0] : 'Folder Pilihan';
      parsed.signature = getParsedEntitySignature(parsed);
      parsed.dupKey = getDuplicateGroupKey(parsed);
      parsedFiles.push(parsed);

      if (!dupBucketMap.has(parsed.dupKey)) dupBucketMap.set(parsed.dupKey, []);
      dupBucketMap.get(parsed.dupKey).push(parsed);

      if (!parsed.isZeroKb) {
        healthySignatures.add(parsed.signature);
      }

      if (parsed.tableName) tableSet.add(parsed.tableName);
      if (parsed.periode && !detectedPeriode) detectedPeriode = parsed.periode;
      if (parsed.tahun && !detectedTahun) detectedTahun = parsed.tahun;
      if (parsed.tipe && !detectedTipe) detectedTipe = parsed.tipe;
      if (parsed.jenisLaporan && !detectedJenisLaporan) detectedJenisLaporan = parsed.jenisLaporan;
      if (parsed.sasaran && !detectedSasaran) detectedSasaran = parsed.sasaran;

      if (parsed.kabCode) {
        detectedKabs.set(parsed.kabCode, (detectedKabs.get(parsed.kabCode) || 0) + 1);
      }

      if (parsed.fileLevel === 'desa') desaFilesCount++;
      else if (parsed.fileLevel === 'kab') kabFilesCount++;
      else kecFilesCount++;
    }

    if (!detectedTipe) detectedTipe = 'dallap';

    // Kumpulkan daftar file 0 KB / di bawah batas ukuran
    parsedFiles.forEach((pf, idx) => {
      if (pf.isZeroKb) {
        const hasValidCopy = healthySignatures.has(pf.signature);
        zeroKbFiles.push({
          id: `zkb_${idx}`,
          pf,
          file: pf.file,
          size: pf.size,
          fileName: pf.fileName,
          fullPath: pf.fullPath,
          rootFolder: pf.rootFolder,
          hasValidCopy,
          selected: !hasValidCopy,
          parentDirHandle: pf.file.parentDirHandle || null,
          rootDirHandle: pf.file.rootDirHandle || null,
          fileHandleName: pf.file.fileHandleName || pf.fileName
        });
      }
    });

    // Urutkan file 0 KB: yang belum punya salinan sehat di atas, lalu per path
    zeroKbFiles.sort((a, b) => {
      if (a.hasValidCopy !== b.hasValidCopy) return a.hasValidCopy ? 1 : -1;
      return (a.fullPath || '').localeCompare(b.fullPath || '', undefined, { numeric: true, sensitivity: 'base' });
    });

    // Kumpulkan grup file duplikat / dobel download (2+ file untuk entitas + tabel + periode yang sama)
    const hasDupSuffix = (name) => /\(\d+\)\.[^.]+$/.test(name || '');
    let excessIdx = 0;
    for (const [dupKey, files] of dupBucketMap.entries()) {
      if (files.length < 2) continue;

      // Pilih 1 file terbaik sebagai file utama (keptFile):
      // 1) Sehat (> threshold), 2) Ukuran terbesar, 3) Tanpa suffix (1)/(2), 4) Terbaru
      const sorted = [...files].sort((a, b) => {
        if (a.isZeroKb !== b.isZeroKb) return a.isZeroKb ? 1 : -1;
        if (b.size !== a.size) return b.size - a.size;
        const aHasSuf = hasDupSuffix(a.fileName);
        const bHasSuf = hasDupSuffix(b.fileName);
        if (aHasSuf !== bHasSuf) return aHasSuf ? 1 : -1;
        return (b.file.lastModified || 0) - (a.file.lastModified || 0);
      });

      const kept = sorted[0];
      const excessList = sorted.slice(1);
      duplicateGroups.push({ dupKey, kept, excessList, totalCount: files.length });

      excessList.forEach(pf => {
        duplicateExcessFiles.push({
          id: `dup_${excessIdx++}`,
          pf,
          file: pf.file,
          size: pf.size,
          fileName: pf.fileName,
          fullPath: pf.fullPath,
          rootFolder: pf.rootFolder,
          keptFileName: kept.fileName,
          keptPath: kept.fullPath,
          keptSize: kept.size,
          keptParentDirHandle: kept.file.parentDirHandle || null,
          keptFileHandleName: kept.file.fileHandleName || kept.fileName,
          groupTotalCount: files.length,
          selected: true,
          parentDirHandle: pf.file.parentDirHandle || null,
          rootDirHandle: pf.file.rootDirHandle || null,
          fileHandleName: pf.file.fileHandleName || pf.fileName
        });
      });
    }

    duplicateExcessFiles.sort((a, b) =>
      (a.fullPath || '').localeCompare(b.fullPath || '', undefined, { numeric: true, sensitivity: 'base' })
    );

    // Deteksi File Penyusup / Tabel Asing (stray table files inside a specific table folder or minority outlier)
    const unscopedByRoot = new Map();
    const rawIntruders = [];
    for (const pf of parsedFiles) {
      const actualTable = normalizeTableName(pf.fileOwnTableName || pf.tableName || '') || 'Lainnya';
      const folderExpect = getExpectedTableFromPath(pf.fullPath);
      if (folderExpect && folderExpect.expectedTable) {
        if (actualTable !== folderExpect.expectedTable) {
          rawIntruders.push({
            pf,
            fileTable: actualTable,
            expectedTable: folderExpect.expectedTable,
            expectedFolder: folderExpect.folderSegment,
            reasonType: 'folder_mismatch',
            reasonText: `Folder "${folderExpect.folderSegment}" untuk ${folderExpect.expectedTable}, bukan ${actualTable}`
          });
        }
      } else {
        const rootKey = pf.rootFolder || 'Folder Pilihan';
        if (!unscopedByRoot.has(rootKey)) unscopedByRoot.set(rootKey, []);
        unscopedByRoot.get(rootKey).push({ pf, actualTable });
      }
    }

    for (const [rootName, list] of unscopedByRoot.entries()) {
      const tableCounts = new Map();
      for (const item of list) {
        tableCounts.set(item.actualTable, (tableCounts.get(item.actualTable) || 0) + 1);
      }
      if (tableCounts.size >= 2) {
        const sortedCounts = Array.from(tableCounts.entries()).sort((a, b) => b[1] - a[1]);
        const [topTable, topCount] = sortedCounts[0];
        if (topCount >= 10 && topTable !== 'Lainnya') {
          const outlierLimit = Math.max(5, Math.floor(topCount * 0.1));
          for (const item of list) {
            const cnt = tableCounts.get(item.actualTable) || 0;
            if (item.actualTable !== topTable && cnt < topCount && cnt <= outlierLimit) {
              rawIntruders.push({
                pf: item.pf,
                fileTable: item.actualTable,
                expectedTable: topTable,
                expectedFolder: rootName,
                reasonType: 'minor_outlier',
                reasonText: `Minoritas: hanya ${cnt} file (dominan ${topTable}: ${topCount} file)`
              });
            }
          }
        }
      }
    }

    intruderFiles = rawIntruders.map((item, idx) => ({
      id: `intr_${idx}`,
      pf: item.pf,
      file: item.pf.file,
      size: item.pf.size,
      fileName: item.pf.fileName,
      fullPath: item.pf.fullPath,
      rootFolder: item.pf.rootFolder,
      fileTable: item.fileTable,
      expectedTable: item.expectedTable,
      expectedFolder: item.expectedFolder,
      reasonType: item.reasonType,
      reasonText: item.reasonText,
      selected: true,
      parentDirHandle: item.pf.file.parentDirHandle || null,
      rootDirHandle: item.pf.file.rootDirHandle || null,
      fileHandleName: item.pf.file.fileHandleName || item.pf.fileName
    })).sort((a, b) =>
      (a.fullPath || '').localeCompare(b.fullPath || '', undefined, { numeric: true, sensitivity: 'base' })
    );

    // Tentukan Kabupaten dominan dari file jika ada
    let topKabCode = '';
    let topKabCount = 0;
    for (const [code, count] of detectedKabs.entries()) {
      if (count > topKabCount) {
        topKabCount = count;
        topKabCode = code;
      }
    }

    // 1. Tentukan Effective Scope & Target Wilayah
    let effectiveScope = auditScope;
    let effectiveKab = configKab || topKabCode || '01';
    let effectiveKec = configKec || '';

    if (auditScope === 'auto') {
      if (desaFilesCount > 0 && desaFilesCount >= kecFilesCount) {
        effectiveScope = 'desa_kab';
      } else if (kecFilesCount > 0) {
        if (topKabCode && detectedKabs.size <= 1) {
          effectiveScope = 'kec_kab';
        } else {
          effectiveScope = 'kec_prov';
        }
      } else if (kabFilesCount > 0) {
        effectiveScope = 'kab_prov';
      } else {
        effectiveScope = 'kec_prov';
      }
    }

    activeEffectiveScope = effectiveScope;
    activeEffectiveKab = effectiveKab;
    activeEffectiveKec = effectiveKec;

    // Sinkronkan kontrol live switcher dashboard
    quickScopeSelect.value = effectiveScope;
    if (masterKab.has(effectiveKab)) quickKabSelect.value = effectiveKab;
    syncQuickDropdownVisibility(effectiveScope);
    if (dashboardSizeThreshold) dashboardSizeThreshold.value = String(zeroKbThreshold);

    // 2. Tentukan Daftar Tabel Target (Expected Tables)
    const expectedTablesList = new Set();
    tableSet.forEach(t => {
      const norm = normalizeTableName(t);
      if (norm) expectedTablesList.add(norm);
    });

    if (effectiveScope !== 'zero_kb') {
      if (expectedTablesMode === 'tahunan') {
        ['Tabel11', 'Tabel16', 'Tabel17', 'Tabel18', 'Tabel19', 'Tabel20'].forEach(t => expectedTablesList.add(normalizeTableName(t)));
      } else if (expectedTablesMode === 'bulanan') {
        ['Tabel1', 'Tabel2', 'Tabel3', 'Tabel4A', 'Tabel4B', 'Tabel5A', 'Tabel5B', 'Tabel6', 'Tabel7A', 'Tabel7B', 'Tabel7C', 'Tabel8', 'Tabel9', 'Tabel10', 'Tabel11', 'Tabel12', 'Tabel13'].forEach(t => expectedTablesList.add(normalizeTableName(t)));
      } else if (expectedTablesMode === 'custom' && customTables) {
        customTables.split(',').map(s => s.trim()).filter(Boolean).forEach(t => expectedTablesList.add(normalizeTableName(t)));
      }
    }

    detectedTables = Array.from(expectedTablesList).sort(naturalSortTables);

    // Inisialisasi tableSummary
    tableSummary = {};
    for (const t of detectedTables) {
      tableSummary[t] = {
        name: t,
        foundCount: 0,
        missingCount: 0,
        zeroKbCount: 0,
        missingEntities: []
      };
    }

    // 3. Bangun Daftar Target Entitas sesuai Scope
    entityMap = {};
    totalMissingFiles = 0;

    const targetEntitiesList = [];

    if (effectiveScope === 'desa_kab') {
      const kabObj = masterKab.get(effectiveKab);
      if (kabObj) {
        kabObj.desas.forEach(d => {
          const key = `DESA_${d.kabCode}_${d.kecCode}_${d.desaCode}`;
          const ent = {
            key,
            type: 'desa',
            code: d.desaCode,
            fullCode: d.fullCode,
            kab: formatTitle(d.kabName),
            kabCode: d.kabCode,
            kec: formatTitle(d.kecName),
            kecCode: d.kecCode,
            desa: formatTitle(d.desaName),
            desaCode: d.desaCode,
            tables: {},
            missingTables: [],
            zeroKbTables: [],
            isComplete: false
          };
          entityMap[key] = ent;
          targetEntitiesList.push(ent);
        });
      }
    } else if (effectiveScope === 'desa_kec') {
      const kecObj = masterKec.get(effectiveKec);
      if (kecObj) {
        kecObj.desas.forEach(d => {
          const key = `DESA_${d.kabCode}_${d.kecCode}_${d.desaCode}`;
          const ent = {
            key,
            type: 'desa',
            code: d.desaCode,
            fullCode: d.fullCode,
            kab: formatTitle(d.kabName),
            kabCode: d.kabCode,
            kec: formatTitle(d.kecName),
            kecCode: d.kecCode,
            desa: formatTitle(d.desaName),
            desaCode: d.desaCode,
            tables: {},
            missingTables: [],
            zeroKbTables: [],
            isComplete: false
          };
          entityMap[key] = ent;
          targetEntitiesList.push(ent);
        });
      }
    } else if (effectiveScope === 'kec_kab') {
      const kabObj = masterKab.get(effectiveKab);
      if (kabObj) {
        Array.from(kabObj.kecs.values()).forEach(kc => {
          const key = `KEC_${kc.kabCode}_${kc.code}`;
          const ent = {
            key,
            type: 'kec',
            code: kc.code,
            fullCode: kc.rawCode,
            kab: formatTitle(kc.kabName),
            kabCode: kc.kabCode,
            kec: formatTitle(kc.kecName),
            kecCode: kc.code,
            desa: '',
            desaCode: '',
            tables: {},
            missingTables: [],
            zeroKbTables: [],
            isComplete: false
          };
          entityMap[key] = ent;
          targetEntitiesList.push(ent);
        });
      }
    } else if (effectiveScope === 'kec_prov') {
      Array.from(masterKec.values()).forEach(kc => {
        const key = `KEC_${kc.kabCode}_${kc.code}`;
        const ent = {
          key,
          type: 'kec',
          code: kc.code,
          fullCode: kc.rawCode,
          kab: formatTitle(kc.kabName),
          kabCode: kc.kabCode,
          kec: formatTitle(kc.kecName),
          kecCode: kc.code,
          desa: '',
          desaCode: '',
          tables: {},
          missingTables: [],
          zeroKbTables: [],
          isComplete: false
        };
        entityMap[key] = ent;
        targetEntitiesList.push(ent);
      });
    } else if (effectiveScope === 'kab_prov') {
      Array.from(masterKab.values()).forEach(kb => {
        const key = `KAB_${kb.code}`;
        const ent = {
          key,
          type: 'kab',
          code: kb.code,
          fullCode: kb.code,
          kab: formatTitle(kb.name),
          kabCode: kb.code,
          kec: '',
          kecCode: '',
          desa: '',
          desaCode: '',
          tables: {},
          missingTables: [],
          zeroKbTables: [],
          isComplete: false
        };
        entityMap[key] = ent;
        targetEntitiesList.push(ent);
      });
    }

    // 4. Petakan File-File Hasil Scan ke Target Entitas (prioritaskan file sehat > 0 KB)
    if (effectiveScope !== 'zero_kb') {
      for (const pf of parsedFiles) {
        const t = pf.tableName;
        if (!t || !tableSummary[t]) continue;

        let targetKey = '';

        if (effectiveScope === 'desa_kab' || effectiveScope === 'desa_kec') {
          let d = pf.matchedDesa;
          if (!d) {
            const loc = pf.locationCode;
            d = masterDesaByFullCode.get(loc);
            if (!d && pf.kab && pf.kec && pf.desa) {
              d = masterDesaByNameKey.get(`${cleanKey(pf.kab)}_${cleanKey(pf.kec)}_${cleanKey(pf.desa)}`);
            }
            if (!d && pf.kec && pf.desa) {
              d = masterDesaByKecDesa.get(`${cleanKey(pf.kec)}_${cleanKey(pf.desa)}`);
            }
            if (!d && pf.kabCode && pf.desaCode) {
              d = masterDesaByKabDesaCode.get(`${pf.kabCode}_${pf.desaCode}`);
            }
          }

          if (d) {
            targetKey = `DESA_${d.kabCode}_${d.kecCode}_${d.desaCode}`;
          }
        } else if (effectiveScope === 'kec_kab' || effectiveScope === 'kec_prov') {
          let kc = pf.matchedKec;
          if (!kc) {
            const loc = pf.locationCode;
            kc = masterKecByCode.get(loc) || masterKecByCode.get(loc.slice(0, 4)) || masterKecByCode.get(loc.slice(2, 6));
            if (!kc && pf.kab && pf.kec) {
              kc = masterKecByName.get(`${cleanKey(pf.kab)}_${cleanKey(pf.kec)}`);
            }
          }

          if (kc) {
            targetKey = `KEC_${kc.kabCode}_${kc.code}`;
          }
        } else if (effectiveScope === 'kab_prov') {
          let kb = pf.matchedKab || masterKab.get(pf.kabCode);
          if (!kb && pf.kab) {
            kb = Array.from(masterKab.values()).find(k => cleanKey(k.name) === cleanKey(pf.kab));
          }
          if (kb) {
            targetKey = `KAB_${kb.code}`;
          }
        }

        if (targetKey && entityMap[targetKey]) {
          const existing = entityMap[targetKey].tables[t];
          // Jangan timpa file sehat (> threshold) dengan file 0 KB
          if (!existing || existing.isZeroKb || !pf.isZeroKb) {
            const prevCount = existing ? (existing.fileCount || 1) : 0;
            const prevPaths = existing ? (existing.duplicatePaths || [existing.path]) : [];
            const nextPaths = prevPaths.includes(pf.fullPath) ? prevPaths : [...prevPaths, pf.fullPath];
            entityMap[targetKey].tables[t] = {
              name: pf.fileName,
              path: pf.fullPath,
              size: pf.size,
              isZeroKb: pf.isZeroKb,
              fileCount: prevCount + 1,
              duplicatePaths: nextPaths,
              lastModified: pf.file.lastModified,
              periode: pf.periode,
              tahun: pf.tahun,
              tipe: pf.tipe,
              jenisLaporan: pf.jenisLaporan,
              sasaran: pf.sasaran
            };
          } else if (existing) {
            existing.fileCount = (existing.fileCount || 1) + 1;
            existing.duplicatePaths = existing.duplicatePaths || [existing.path];
            if (!existing.duplicatePaths.includes(pf.fullPath)) {
              existing.duplicatePaths.push(pf.fullPath);
            }
          }
        }
      }

      // 5. Evaluasi Kelengkapan dan Hitung Total Missing (termasuk 0 KB jika aktif)
      const allEntities = Object.values(entityMap);

      for (const ent of allEntities) {
        ent.missingTables = [];
        ent.zeroKbTables = [];
        for (const t of detectedTables) {
          const fileObj = ent.tables[t];
          const isDamagedZeroKb = Boolean(fileObj && fileObj.isZeroKb);
          if (fileObj && (!isDamagedZeroKb || !treatZeroKbAsMissing)) {
            tableSummary[t].foundCount++;
          } else {
            ent.missingTables.push(t);
            if (isDamagedZeroKb) {
              ent.zeroKbTables.push(t);
              tableSummary[t].zeroKbCount++;
              totalZeroKbInEntities++;
            }
            tableSummary[t].missingCount++;
            tableSummary[t].missingEntities.push(ent);
            totalMissingFiles++;
          }
        }
        ent.isComplete = (ent.missingTables.length === 0);
      }

      allEntities.sort((a, b) => {
        if (b.missingTables.length !== a.missingTables.length) {
          return b.missingTables.length - a.missingTables.length;
        }
        return (a.fullCode || a.code || '').localeCompare(b.fullCode || b.code || '');
      });
    }

    // Hitung kelengkapan target wilayah per Kab/Kota & Tabel (Target Wajib vs Sehat vs 0 KB vs Belum Ada)
    kabCoverageRows = computeKabCoverageRows();

    loadingFill.style.width = '100%';

    // Reset & jalankan audit sidik jari isi file di latar belakang (deteksi nama beda, isi sama)
    contentDupGroups = [];
    contentDupItems = [];
    swappedPathSet = new Set();
    renderContentDuplicatesSection();
    runContentAuditAsync();

    // Render Dashboard
    renderDashboard();
    showDashboardState();

    if (effectiveScope === 'zero_kb') {
      const zCount = zeroKbFiles.length;
      const totalNeededCov = kabCoverageRows.reduce((acc, r) => acc + r.totalNeeded, 0);
      showToast(
        totalNeededCov > 0 || zCount > 0
          ? `Selesai memindai ${parsedFiles.length.toLocaleString('id-ID')} file: ${zCount} file 0 KB, total butuh ${totalNeededCov} file agar seluruh kab/tabel lengkap 100%!`
          : `Selesai memindai ${parsedFiles.length.toLocaleString('id-ID')} file: semua file sehat & lengkap 100%!`,
        (totalNeededCov > 0 || zCount > 0) ? 'info' : 'success'
      );
    } else {
      const zMsg = zeroKbFiles.length > 0 ? ` (${zeroKbFiles.length} file 0 KB terdeteksi!)` : '';
      showToast(`Berhasil memindai ${parsedFiles.length.toLocaleString('id-ID')} file untuk target ${Object.keys(entityMap).length} entitas${zMsg}.`, 'success');
    }
  }

  // ── 5B. Kalkulasi Kelengkapan Target Wilayah per Kab/Kota & Tabel ──
  function computeKabCoverageRows() {
    // Kelompokkan berdasarkan (fileLevel, periode, tahun, tipe)
    // Di dalam tiap kelompok, cek semua Kab/Kota terdeteksi x semua Tabel terdeteksi
    const bucketMap = new Map();

    for (const pf of parsedFiles) {
      const level = pf.fileLevel;
      if (level !== 'kec' && level !== 'desa') continue;

      let kabCode = pf.kabCode;
      if (!kabCode && pf.kab) {
        const foundKb = Array.from(masterKab.values()).find(k => cleanKey(k.name) === cleanKey(pf.kab));
        if (foundKb) kabCode = foundKb.code;
      }
      if (!kabCode || !masterKab.has(kabCode)) continue;

      const tableName = normalizeTableName(pf.tableName || '') || pf.tableName;
      if (!tableName || tableName === 'Lainnya') continue;

      const periode = pf.periode || detectedPeriode || '';
      const tahun = pf.tahun || detectedTahun || '';
      const tipe = pf.tipe || detectedTipe || 'dallap';
      const bucketKey = `${level}|${periode}|${tahun}|${tipe}`;

      if (!bucketMap.has(bucketKey)) {
        bucketMap.set(bucketKey, {
          level,
          periode,
          tahun,
          tipe,
          jenisLaporan: pf.jenisLaporan || '',
          sasaran: pf.sasaran || '',
          kabCodes: new Set(),
          tables: new Set(),
          filesBySlot: new Map() // `${kabCode}|${tableName}|${entityCode}` -> { healthy: number, zeroKbFiles: [] }
        });
      }

      const bucket = bucketMap.get(bucketKey);
      bucket.kabCodes.add(kabCode);
      bucket.tables.add(tableName);

      // Tentukan kode entitas (kecCode untuk kec, fullCode/desaKey untuk desa)
      let entityId = '';
      if (level === 'kec') {
        let kc = pf.matchedKec;
        if (!kc) {
          const loc = pf.locationCode;
          kc = masterKecByCode.get(loc) || masterKecByCode.get(loc.slice(0, 4)) || masterKecByCode.get(loc.slice(2, 6));
          if (!kc && pf.kab && pf.kec) {
            kc = masterKecByName.get(`${cleanKey(pf.kab)}_${cleanKey(pf.kec)}`);
          }
        }
        if (kc && kc.kabCode === kabCode) {
          entityId = kc.code;
        }
      } else if (level === 'desa') {
        let d = pf.matchedDesa;
        if (!d) {
          const loc = pf.locationCode;
          d = masterDesaByFullCode.get(loc);
          if (!d && pf.kab && pf.kec && pf.desa) {
            d = masterDesaByNameKey.get(`${cleanKey(pf.kab)}_${cleanKey(pf.kec)}_${cleanKey(pf.desa)}`);
          }
          if (!d && pf.kec && pf.desa) {
            d = masterDesaByKecDesa.get(`${cleanKey(pf.kec)}_${cleanKey(pf.desa)}`);
          }
          if (!d && pf.kabCode && pf.desaCode) {
            d = masterDesaByKabDesaCode.get(`${pf.kabCode}_${pf.desaCode}`);
          }
        }
        if (d && d.kabCode === kabCode) {
          entityId = `${d.kecCode}_${d.desaCode}`;
        }
      }

      if (entityId) {
        const slotKey = `${kabCode}|${tableName}|${entityId}`;
        if (!bucket.filesBySlot.has(slotKey)) {
          bucket.filesBySlot.set(slotKey, { healthyCount: 0, zeroKbCount: 0, sampleZeroFile: null });
        }
        const slot = bucket.filesBySlot.get(slotKey);
        if (pf.isZeroKb) {
          slot.zeroKbCount++;
          if (!slot.sampleZeroFile) slot.sampleZeroFile = pf;
        } else {
          slot.healthyCount++;
        }
      }
    }

    const rows = [];
    let rowIdx = 0;

    for (const bucket of bucketMap.values()) {
      const sortedKabs = Array.from(bucket.kabCodes).sort();
      const sortedTables = Array.from(bucket.tables).sort(naturalSortTables);

      for (const kabCode of sortedKabs) {
        const kabObj = masterKab.get(kabCode);
        if (!kabObj) continue;

        const targetEntities = bucket.level === 'desa'
          ? kabObj.desas
          : Array.from(kabObj.kecs.values());

        for (const tableName of sortedTables) {
          let healthyCount = 0;
          let zeroKbRawFileCount = 0;
          const zeroKbEntities = [];
          const absentEntities = [];

          for (const target of targetEntities) {
            const entityId = bucket.level === 'desa' ? `${target.kecCode}_${target.desaCode}` : target.code;
            const slotKey = `${kabCode}|${tableName}|${entityId}`;
            const slot = bucket.filesBySlot.get(slotKey);

            if (slot && slot.healthyCount > 0) {
              healthyCount++;
              // Catat jika ada duplikat 0 KB juga di slot ini (tidak menambah butuh unduh)
            } else if (slot && slot.zeroKbCount > 0) {
              zeroKbRawFileCount += slot.zeroKbCount;
              zeroKbEntities.push({
                code: bucket.level === 'desa' ? target.desaCode : target.code,
                kab: formatTitle(kabObj.name),
                kabCode: kabObj.code,
                kec: formatTitle(bucket.level === 'desa' ? target.kecName : target.kecName),
                kecCode: bucket.level === 'desa' ? target.kecCode : target.code,
                desa: bucket.level === 'desa' ? formatTitle(target.desaName) : '',
                desaCode: bucket.level === 'desa' ? target.desaCode : '',
                rawZeroCount: slot.zeroKbCount,
                sampleFile: slot.sampleZeroFile
              });
            } else {
              absentEntities.push({
                code: bucket.level === 'desa' ? target.desaCode : target.code,
                kab: formatTitle(kabObj.name),
                kabCode: kabObj.code,
                kec: formatTitle(target.kecName),
                kecCode: bucket.level === 'desa' ? target.kecCode : target.code,
                desa: bucket.level === 'desa' ? formatTitle(target.desaName) : '',
                desaCode: bucket.level === 'desa' ? target.desaCode : ''
              });
            }
          }

          const totalNeeded = zeroKbEntities.length + absentEntities.length;
          rows.push({
            id: `cov_${rowIdx++}`,
            kabCode: kabObj.code,
            kabName: formatTitle(kabObj.name),
            level: bucket.level,
            tableName,
            periode: bucket.periode,
            tahun: bucket.tahun,
            tipe: bucket.tipe,
            jenisLaporan: bucket.jenisLaporan,
            sasaran: bucket.sasaran,
            targetCount: targetEntities.length,
            healthyCount,
            zeroKbEntities,
            zeroKbRawFileCount,
            absentEntities,
            totalNeeded,
            isComplete: totalNeeded === 0
          });
        }
      }
    }

    // Urutkan: yang paling banyak kurang di atas, lalu nama Kab & Tabel
    rows.sort((a, b) => {
      if (b.totalNeeded !== a.totalNeeded) return b.totalNeeded - a.totalNeeded;
      const kCmp = a.kabCode.localeCompare(b.kabCode);
      if (kCmp !== 0) return kCmp;
      return naturalSortTables(a.tableName, b.tableName);
    });

    return rows;
  }

  // ── 6. Render Dashboard & KPI Metrics ───────────────────
  function renderDashboard() {
    const isZeroKbMode = (activeEffectiveScope === 'zero_kb');
    const needDownloadZeroKb = zeroKbFiles.filter(z => !z.hasValidCopy);
    const uniqueNeedDownloadZeroKbCount = buildRetryItemsFromZeroKb(needDownloadZeroKb).length;
    const dupExcessCount = duplicateExcessFiles.length;
    const dupGroupCount = duplicateGroups.length;
    const uniqueFilesCount = Math.max(0, parsedFiles.length - dupExcessCount);

    // Update indikator Duplikat di KPI Card Total File
    if (statDupJumpPill) {
      if (dupExcessCount > 0) {
        statDupJumpPill.style.display = 'inline-block';
        statDupJumpPill.textContent = `♊ ${dupExcessCount.toLocaleString('id-ID')} Dobel ↓`;
        statDupJumpPill.title = `Ditemukan ${dupGroupCount} wilayah/tabel yang dobel download (${dupExcessCount} file salinan berlebih) — klik untuk melihat & membersihkannya`;
      } else {
        statDupJumpPill.style.display = 'none';
      }
    }
    if (cardTotalFilesStat) {
      cardTotalFilesStat.style.cursor = dupExcessCount > 0 ? 'pointer' : 'default';
      cardTotalFilesStat.title = dupExcessCount > 0
        ? `${parsedFiles.length} file fisik (${uniqueFilesCount} unik + ${dupExcessCount} file dobel) — klik untuk lompat ke daftar duplikat`
        : '';
    }

    // Update indikator File Penyusup di KPI Card Total Tabel
    const intruderCount = intruderFiles.length;
    if (statIntruderJumpPill) {
      if (intruderCount > 0) {
        statIntruderJumpPill.style.display = 'inline-block';
        statIntruderJumpPill.textContent = `🕵️ ${intruderCount.toLocaleString('id-ID')} Penyusup ↓`;
        statIntruderJumpPill.title = `Ditemukan ${intruderCount} file dari tabel lain (penyusup) — klik untuk melihat & menghapusnya`;
      } else {
        statIntruderJumpPill.style.display = 'none';
      }
    }
    if (cardTablesStat) {
      cardTablesStat.style.cursor = intruderCount > 0 ? 'pointer' : 'default';
      cardTablesStat.title = intruderCount > 0
        ? `Ditemukan ${intruderCount} file penyusup dari tabel lain — klik untuk melihat & menghapusnya`
        : '';
    }

    // Update KPI Card 0 KB (selalu tampil di semua mode)
    if (statZeroKbCount) {
      statZeroKbCount.textContent = zeroKbFiles.length.toLocaleString('id-ID');
      statZeroKbCount.className = zeroKbFiles.length > 0 ? 'stat-value text-warning' : 'stat-value text-success';
    }
    if (statZeroKbLabel) {
      statZeroKbLabel.textContent = zeroKbThreshold === 0 ? 'File 0 KB / Kosong' : `File ≤ ${formatFileSize(zeroKbThreshold)}`;
    }
    if (statZeroKbSub) {
      if (zeroKbFiles.length === 0) {
        statZeroKbSub.textContent = 'Semua file sehat (> 0 B)';
        statZeroKbSub.title = 'Tidak ada file berukuran 0 KB / kosong';
      } else if (uniqueNeedDownloadZeroKbCount === 0) {
        statZeroKbSub.textContent = 'Semua sudah ada salinan sehat';
        statZeroKbSub.title = `${zeroKbFiles.length} file 0 KB ditemukan, tetapi seluruhnya sudah memiliki file salinan sehat (> ${formatFileSize(zeroKbThreshold)}).`;
      } else if (needDownloadZeroKb.length > uniqueNeedDownloadZeroKbCount) {
        statZeroKbSub.textContent = `${uniqueNeedDownloadZeroKbCount.toLocaleString('id-ID')} unik perlu unduh (${needDownloadZeroKb.length.toLocaleString('id-ID')} file fisik)`;
        statZeroKbSub.title = `${zeroKbFiles.length} file 0 KB di disk: ${uniqueNeedDownloadZeroKbCount} antrean unik perlu diunduh ulang (dari ${needDownloadZeroKb.length} file termasuk duplikat), ${zeroKbFiles.length - needDownloadZeroKb.length} sudah punya salinan sehat.`;
      } else {
        statZeroKbSub.textContent = `${uniqueNeedDownloadZeroKbCount.toLocaleString('id-ID')} file perlu unduh ulang`;
        statZeroKbSub.title = `${zeroKbFiles.length} file berukuran ≤ ${formatFileSize(zeroKbThreshold)} (${uniqueNeedDownloadZeroKbCount} belum ada salinan sehat, ${zeroKbFiles.length - needDownloadZeroKb.length} sudah ada salinan sehat)`;
      }
    }

    // ── MODE KHUSUS: CEK FILE 0 KB / RUSAK (LINTAS FOLDER) ──
    if (isZeroKbMode) {
      const totalFiles = parsedFiles.length;
      const healthyFiles = totalFiles - zeroKbFiles.length;
      const totalCovTarget = kabCoverageRows.reduce((s, r) => s + r.targetCount, 0);
      const totalCovHealthy = kabCoverageRows.reduce((s, r) => s + r.healthyCount, 0);
      const totalCovZeroUnique = kabCoverageRows.reduce((s, r) => s + r.zeroKbEntities.length, 0);
      const totalCovAbsent = kabCoverageRows.reduce((s, r) => s + r.absentEntities.length, 0);
      const totalCovNeeded = kabCoverageRows.reduce((s, r) => s + r.totalNeeded, 0);
      const completenessCovPct = totalCovTarget > 0
        ? ((totalCovHealthy / totalCovTarget) * 100).toFixed(1)
        : (totalFiles > 0 ? ((healthyFiles / totalFiles) * 100).toFixed(1) : '100.0');

      dashboardScopeBadge.textContent = `🩹 Mode: Cek File 0 KB & Kelengkapan Wilayah (Lintas Folder)`;
      dashboardScopeSubinfo.textContent = `${scannedFolders.length} Folder • ${totalFiles.toLocaleString('id-ID')} File • ${zeroKbFiles.length} File 0 KB • ${totalCovAbsent} Wilayah Belum Ada` +
        (intruderCount > 0 ? ` • 🕵️ ${intruderCount.toLocaleString('id-ID')} Penyusup` : '');

      statTotalFiles.textContent = totalFiles.toLocaleString('id-ID');
      statFolderName.textContent = dupExcessCount > 0
        ? `${uniqueFilesCount.toLocaleString('id-ID')} unik + ${dupExcessCount.toLocaleString('id-ID')} duplikat (${folderName})`
        : folderName;

      if (statTablesLabel) statTablesLabel.textContent = 'File Sehat (> Batas)';
      statTotalTables.textContent = healthyFiles.toLocaleString('id-ID');
      statTablesList.textContent = `Ukuran > ${formatFileSize(zeroKbThreshold)}`;

      statTargetLabel.textContent = totalCovTarget > 0 ? 'Total Target Wajib' : 'Folder Terpindai';
      statTotalItems.textContent = (totalCovTarget > 0 ? totalCovTarget : scannedFolders.length).toLocaleString('id-ID');
      statMasterInfo.textContent = totalCovTarget > 0
        ? `${totalCovHealthy.toLocaleString('id-ID')} sehat dari ${totalCovTarget.toLocaleString('id-ID')} target`
        : `${detectedTables.length} tabel terdeteksi`;

      const displayNeeded = totalCovNeeded > 0 ? totalCovNeeded : needDownloadZeroKb.length;
      statMissingLabel.textContent = 'Total Butuh Download';
      statMissingCount.textContent = displayNeeded.toLocaleString('id-ID');
      statMissingFilesTotal.textContent = totalCovTarget > 0
        ? `${totalCovZeroUnique} ganti 0 KB + ${totalCovAbsent} belum ada`
        : `${needDownloadZeroKb.length} file 0 KB`;

      if (statCompletenessLabel) statCompletenessLabel.textContent = totalCovTarget > 0 ? 'Kelengkapan Target Sehat' : 'Tingkat File Sehat';
      statCompletenessPct.textContent = `${completenessCovPct}%`;
      statCompletenessBar.style.width = `${completenessCovPct}%`;

      // Alert Banner khusus Mode 0 KB + Kelengkapan Wilayah
      if (totalCovNeeded > 0 || zeroKbFiles.length > 0) {
        alertBanner.className = 'alert-banner';
        if (totalCovAbsent > 0) {
          alertTitle.textContent = `Butuh ${totalCovNeeded.toLocaleString('id-ID')} file untuk lengkap 100% (${totalCovZeroUnique} ganti 0 KB + ${totalCovAbsent} belum ada file)!`;
          alertDesc.innerHTML = `Ditemukan <strong>${zeroKbFiles.length} file fisik 0 KB</strong> (${totalCovZeroUnique} wilayah unik) dan <strong>${totalCovAbsent} wilayah yang belum ada filenya sama sekali</strong> dari total <strong>${totalCovTarget} target wajib</strong>. Klik tombol di kanan untuk mengantrekan semuanya sekaligus!`;
          btnQueueRetry.innerHTML = `⚡ Lengkapi Semua (${totalCovNeeded} File)`;
        } else {
          alertTitle.textContent = `Ditemukan ${zeroKbFiles.length.toLocaleString('id-ID')} file berukuran ${zeroKbThreshold === 0 ? '0 KB (kosong)' : '≤ ' + formatFileSize(zeroKbThreshold)}!`;
          alertDesc.innerHTML = `Dari <strong>${totalFiles.toLocaleString('id-ID')} file</strong> di <strong>${scannedFolders.length} folder</strong>, terdapat <strong>${needDownloadZeroKb.length} file</strong> yang perlu diunduh ulang` +
            (zeroKbFiles.length > needDownloadZeroKb.length ? ` (dan ${zeroKbFiles.length - needDownloadZeroKb.length} file 0 KB yang sudah punya salinan sehat).` : '.');
          btnQueueRetry.innerHTML = `⚡ Antrekan ${totalCovZeroUnique || needDownloadZeroKb.length || zeroKbFiles.length} File 0 KB`;
        }
        btnCopyMissingOnly.style.display = 'inline-flex';
        btnCopyMissingOnly.innerHTML = '📋 Salin Daftar 0 KB';
        btnQueueRetry.style.display = 'inline-flex';
        btnQueueRetry.style.background = '';
      } else {
        alertBanner.className = 'alert-banner all-complete';
        alertTitle.textContent = `🎉 Sempurna! Semua file sehat (0 file 0 KB) & target wilayah lengkap 100%!`;
        alertDesc.textContent = `Seluruh ${totalFiles.toLocaleString('id-ID')} file di ${scannedFolders.length} folder berukuran sehat (> ${formatFileSize(zeroKbThreshold)}) dan lengkap.`;
        btnCopyMissingOnly.style.display = 'none';
        btnQueueRetry.style.display = 'none';
      }

      // Sembunyikan section matriks kelengkapan normal, tampilkan Coverage per Kab/Tabel + Panel 0 KB
      sectionTopMissing.style.display = 'none';
      if (sectionTableSummary) sectionTableSummary.style.display = 'none';
      if (sectionMatrix) sectionMatrix.style.display = 'none';

      renderKabCoverageSection(true);
      renderIntruderSection();
      renderZeroKbSection(true);
      renderDuplicatesSection();
      return;
    }

    // ── MODE NORMAL (KELENGKAPAN DESA / KEC / KAB) ──────────
    if (sectionKabCoverage) sectionKabCoverage.style.display = 'none';
    if (sectionTableSummary) sectionTableSummary.style.display = 'block';
    if (sectionMatrix) sectionMatrix.style.display = 'block';
    if (statTablesLabel) statTablesLabel.textContent = 'Total Tabel Ditemukan';
    if (statCompletenessLabel) statCompletenessLabel.textContent = 'Tingkat Kelengkapan';
    btnCopyMissingOnly.innerHTML = '📋 Salin Yang Kurang';
    btnQueueRetry.style.background = '';
    btnQueueRetry.innerHTML = totalMissingFiles > 0
      ? `⚡ Download Ulang Semua (${totalMissingFiles.toLocaleString('id-ID')} File)`
      : '⚡ Siapkan Download Ulang';
    btnQueueRetry.title = totalZeroKbInEntities > 0
      ? `Memasukkan semua ${totalMissingFiles} file ke antrean (gabungan file belum ada + ${totalZeroKbInEntities} pengganti file 0 KB)`
      : `Memasukkan semua ${totalMissingFiles} file yang kurang ke antrean download`;

    const allEntities = Object.values(entityMap);
    const totalEntities = allEntities.length;
    const missingEntities = allEntities.filter(e => !e.isComplete);
    const completeEntities = allEntities.filter(e => e.isComplete);

    const totalPossibleFiles = totalEntities * detectedTables.length;
    const completenessPct = totalPossibleFiles > 0
      ? Math.min(100, Math.max(0, ((totalPossibleFiles - totalMissingFiles) / totalPossibleFiles) * 100)).toFixed(1)
      : 100;

    // Scope Bar Text
    let scopeBadgeText = '';
    let targetEntityName = 'Entitas';
    let kabObj = masterKab.get(activeEffectiveKab);
    let kabNameFormatted = kabObj ? kabObj.name : 'Kabupaten';

    if (activeEffectiveScope === 'desa_kab') {
      scopeBadgeText = `🏘️ Mode: Semua Desa di ${kabNameFormatted}`;
      targetEntityName = 'Desa';
    } else if (activeEffectiveScope === 'desa_kec') {
      const kc = masterKec.get(activeEffectiveKec);
      scopeBadgeText = `🏡 Mode: Desa di Kec. ${kc ? kc.kecName : ''} (${kabNameFormatted})`;
      targetEntityName = 'Desa';
    } else if (activeEffectiveScope === 'kec_kab') {
      scopeBadgeText = `🏛️ Mode: Semua Kecamatan di ${kabNameFormatted}`;
      targetEntityName = 'Kecamatan';
    } else if (activeEffectiveScope === 'kec_prov') {
      scopeBadgeText = `🗺️ Mode: Semua Kecamatan se-Provinsi Aceh`;
      targetEntityName = 'Kecamatan';
    } else if (activeEffectiveScope === 'kab_prov') {
      scopeBadgeText = `🏙️ Mode: Kabupaten/Kota se-Provinsi Aceh`;
      targetEntityName = 'Kabupaten';
    }

    dashboardScopeBadge.textContent = scopeBadgeText;
    dashboardScopeSubinfo.textContent = `Target: ${totalEntities.toLocaleString('id-ID')} ${targetEntityName} • ${detectedTables.length} Tabel Diharapkan • ${parsedFiles.length.toLocaleString('id-ID')} File di Disk` +
      (zeroKbFiles.length > 0 ? ` • ⚠️ ${zeroKbFiles.length.toLocaleString('id-ID')} File 0 KB` : '') +
      (dupExcessCount > 0 ? ` • ♊ ${dupExcessCount.toLocaleString('id-ID')} Duplikat` : '') +
      (intruderCount > 0 ? ` • 🕵️ ${intruderCount.toLocaleString('id-ID')} Penyusup` : '');

    // KPI Values
    statTotalFiles.textContent = parsedFiles.length.toLocaleString('id-ID');
    statFolderName.textContent = dupExcessCount > 0
      ? `${uniqueFilesCount.toLocaleString('id-ID')} unik + ${dupExcessCount.toLocaleString('id-ID')} duplikat (${folderName})`
      : folderName;
    statFolderName.title = dupExcessCount > 0
      ? `${parsedFiles.length} file fisik = ${uniqueFilesCount} file unik + ${dupExcessCount} file salinan ganda (dobel download)`
      : folderName;
    statTotalTables.textContent = detectedTables.length;
    statTablesList.textContent = detectedTables.join(', ') || '-';
    statTotalItems.textContent = totalEntities.toLocaleString('id-ID');
    statTargetLabel.textContent = `Total Target ${targetEntityName}`;
    statMasterInfo.textContent = `${scopeBadgeText.replace(/^[^\w]+/, '')}`;

    statMissingCount.textContent = missingEntities.length.toLocaleString('id-ID');
    statMissingLabel.textContent = `${targetEntityName} Kurang File`;
    statMissingFilesTotal.textContent = totalZeroKbInEntities > 0
      ? `${totalMissingFiles.toLocaleString('id-ID')} file (${totalZeroKbInEntities} file 0 KB)`
      : `${totalMissingFiles.toLocaleString('id-ID')} file belum terunduh`;

    statCompletenessPct.textContent = `${completenessPct}%`;
    statCompletenessBar.style.width = `${completenessPct}%`;

    // Alert Banner
    if (missingEntities.length > 0) {
      alertBanner.className = 'alert-banner';
      alertTitle.textContent = `Ditemukan ${missingEntities.length} ${targetEntityName.toLowerCase()} dengan file kurang${totalZeroKbInEntities > 0 ? '/0 KB' : ''} (${totalMissingFiles} file)!`;
      alertDesc.innerHTML = `Dari ${detectedTables.length} tabel yang diperiksa, terdapat <strong>${missingEntities.length} ${targetEntityName.toLowerCase()}</strong> yang belum lengkap dengan total <strong>${totalMissingFiles} file .xlsx</strong> yang harus diunduh` +
        (totalZeroKbInEntities > 0 ? ` (termasuk <strong>${totalZeroKbInEntities} file berukuran 0 KB</strong>).` : '.');
      btnCopyMissingOnly.style.display = 'inline-flex';
      btnQueueRetry.style.display = 'inline-flex';
      sectionTopMissing.style.display = 'block';
      if (missingInsightCard) missingInsightCard.style.display = 'block';
    } else {
      alertBanner.className = 'alert-banner all-complete';
      alertTitle.textContent = `🎉 Sempurna! Semua file unduhan telah lengkap 100%!`;
      alertDesc.textContent = `Seluruh ${totalEntities} ${targetEntityName.toLowerCase()} memiliki file lengkap dan sehat di seluruh ${detectedTables.length} tabel.` +
        (zeroKbFiles.length > 0 ? ` (Catatan: ditemukan ${zeroKbFiles.length} file 0 KB duplikat yang sudah memiliki salinan sehat.)` : '');
      btnCopyMissingOnly.style.display = 'none';
      btnQueueRetry.style.display = 'none';
      sectionTopMissing.style.display = 'none';
      if (missingInsightCard) missingInsightCard.style.display = 'none';
    }

    // Tabs
    tabCountMissing.textContent = missingEntities.length;
    tabCountAll.textContent = totalEntities;
    tabCountComplete.textContent = completeEntities.length;

    // Render Panel File Penyusup, File 0 KB, & File Duplikat jika ada temuan
    renderIntruderSection();
    renderZeroKbSection(false);
    renderDuplicatesSection();

    // Render Section: Top Missing Cards
    renderTopMissingGrid(missingEntities, targetEntityName);

    // Render Section: Table Summary Grid
    renderTableSummaryGrid(totalEntities);

    // Populate Filter Dropdowns in Matrix
    populateFilterDropdowns(allEntities);

    // Render Matrix Table
    renderMatrixTable();
  }

  // ── 6A. Render Panel Cek Kelengkapan Target Wilayah (per Kab & Tabel) ──
  function renderKabCoverageSection(show = false) {
    if (!sectionKabCoverage) return;

    if (!show || kabCoverageRows.length === 0) {
      sectionKabCoverage.style.display = 'none';
      return;
    }

    sectionKabCoverage.style.display = 'block';

    const totalNeededAll = kabCoverageRows.reduce((s, r) => s + r.totalNeeded, 0);
    const totalZeroUnique = kabCoverageRows.reduce((s, r) => s + r.zeroKbEntities.length, 0);
    const totalAbsentAll = kabCoverageRows.reduce((s, r) => s + r.absentEntities.length, 0);

    if (coverageTotalNeededBadge) {
      coverageTotalNeededBadge.textContent = totalNeededAll > 0
        ? `Butuh ${totalNeededAll.toLocaleString('id-ID')} File (${totalZeroUnique} 0 KB + ${totalAbsentAll} Belum Ada)`
        : '✅ Semua Lengkap 100%';
    }
    if (btnCoverageQueueAll) {
      btnCoverageQueueAll.style.display = totalNeededAll > 0 ? 'inline-flex' : 'none';
      btnCoverageQueueAll.textContent = `⚡ Lengkapi Semua (${totalNeededAll} File: 0 KB + Belum Ada)`;
    }

    // Populate dropdown filter
    if (selectCoverageKab) {
      const kabNames = Array.from(new Set(kabCoverageRows.map(r => r.kabName))).sort((a, b) => a.localeCompare(b));
      const prev = coverageFilterKab;
      selectCoverageKab.innerHTML = '<option value="">Semua Kabupaten Terdeteksi</option>' +
        kabNames.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
      if (kabNames.includes(prev)) selectCoverageKab.value = prev;
      else coverageFilterKab = '';
    }

    if (selectCoverageTable) {
      const tblNames = Array.from(new Set(kabCoverageRows.map(r => r.tableName))).sort(naturalSortTables);
      const prev = coverageFilterTable;
      selectCoverageTable.innerHTML = '<option value="">Semua Tabel</option>' +
        tblNames.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
      if (tblNames.includes(prev)) selectCoverageTable.value = prev;
      else coverageFilterTable = '';
    }

    renderKabCoverageTable();
  }

  function renderKabCoverageTable() {
    if (!coverageTbody) return;

    const filtered = kabCoverageRows.filter(r => {
      if (coverageOnlyIncomplete && r.isComplete) return false;
      if (coverageFilterKab && r.kabName !== coverageFilterKab) return false;
      if (coverageFilterTable && r.tableName !== coverageFilterTable) return false;
      if (coverageSearchQuery) {
        const missingNames = [
          ...r.zeroKbEntities.map(e => `${e.kec} ${e.desa}`),
          ...r.absentEntities.map(e => `${e.kec} ${e.desa}`)
        ].join(' ');
        const hay = `${r.kabName} ${r.tableName} ${r.periode} ${r.tipe} ${missingNames}`.toLowerCase();
        if (!hay.includes(coverageSearchQuery)) return false;
      }
      return true;
    });

    if (coverageTableInfo) {
      coverageTableInfo.textContent = `Menampilkan ${filtered.length} dari ${kabCoverageRows.length} kombinasi Kab/Kota × Tabel`;
    }

    if (filtered.length === 0) {
      coverageTbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:30px; color:var(--text-muted);">
        ${kabCoverageRows.every(r => r.isComplete)
          ? '🎉 Semua Kabupaten & Tabel yang terdeteksi sudah lengkap 100% dan bebas file 0 KB!'
          : 'Tidak ada baris yang cocok dengan filter ini.'}
      </td></tr>`;
      return;
    }

    coverageTbody.innerHTML = filtered.map((r, idx) => {
      const unitLabel = r.level === 'desa' ? 'Desa' : 'Kec';
      const levelBadge = r.level === 'desa'
        ? '<span class="badge-level badge-level-desa">🏘️ Desa</span>'
        : '<span class="badge-level badge-level-kec">🏛️ Kecamatan</span>';
      const periodStr = [formatPeriodeLabel(r.periode), r.tahun && r.tahun !== r.periode ? r.tahun : '', r.tipe].filter(Boolean).join(' • ');

      // Chips preview wilayah 0 KB & Belum Ada
      const previewChips = [];
      const maxChips = 6;
      for (const ze of r.zeroKbEntities) {
        if (previewChips.length >= maxChips) break;
        const lbl = r.level === 'desa' ? `${ze.desa} (${ze.kec})` : ze.kec;
        const dupInfo = ze.rawZeroCount > 1 ? ` ×${ze.rawZeroCount}` : '';
        previewChips.push(`<span class="cov-chip-zero" title="File 0 KB di disk (${ze.rawZeroCount} file)">🩹 ${escapeHtml(lbl)}${dupInfo}</span>`);
      }
      for (const ae of r.absentEntities) {
        if (previewChips.length >= maxChips) break;
        const lbl = r.level === 'desa' ? `${ae.desa} (${ae.kec})` : ae.kec;
        previewChips.push(`<span class="cov-chip-absent" title="Belum ada file sama sekali di folder">✕ ${escapeHtml(lbl)}</span>`);
      }
      if (r.totalNeeded > maxChips) {
        previewChips.push(`<span class="cov-chip-more">+${r.totalNeeded - maxChips} ${unitLabel} lainnya</span>`);
      }

      const zeroSub = r.zeroKbRawFileCount > r.zeroKbEntities.length
        ? `<div class="coverage-sub">(${r.zeroKbRawFileCount} file duplikat)</div>`
        : '';

      return `<tr class="${r.isComplete ? '' : 'row-incomplete'}">
        <td class="cell-center" style="color:var(--text-muted); font-size:11px;">${idx + 1}</td>
        <td>
          <div style="font-weight:700; color:var(--text-main);">${escapeHtml(r.kabName)}</div>
          <div style="margin-top:3px;">${levelBadge}</div>
        </td>
        <td>
          <div style="font-weight:700; color:var(--primary);">${escapeHtml(r.tableName)}</div>
          <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(periodStr || '-')}</div>
        </td>
        <td class="cell-center">
          <div class="coverage-num">${r.targetCount.toLocaleString('id-ID')}</div>
          <div class="coverage-sub">${unitLabel} wajib</div>
        </td>
        <td class="cell-center">
          <div class="coverage-num coverage-num-ok">${r.healthyCount.toLocaleString('id-ID')}</div>
          <div class="coverage-sub">${Math.round((r.healthyCount / Math.max(1, r.targetCount)) * 100)}%</div>
        </td>
        <td class="cell-center">
          <div class="coverage-num ${r.zeroKbEntities.length > 0 ? 'coverage-num-zero' : ''}">${r.zeroKbEntities.length.toLocaleString('id-ID')} ${unitLabel}</div>
          ${zeroSub}
        </td>
        <td class="cell-center">
          <div class="coverage-num ${r.absentEntities.length > 0 ? 'coverage-num-absent' : ''}">${r.absentEntities.length.toLocaleString('id-ID')} ${unitLabel}</div>
        </td>
        <td class="cell-center">
          ${r.totalNeeded > 0
            ? `<span class="coverage-needed-badge">⚡ ${r.totalNeeded.toLocaleString('id-ID')} file</span>`
            : `<span class="coverage-complete-badge">✅ Lengkap</span>`}
        </td>
        <td>
          ${r.totalNeeded > 0
            ? `<div class="coverage-missing-chips">${previewChips.join('')}</div>`
            : `<span style="font-size:11.5px; color:var(--success); font-weight:600;">Seluruh ${r.targetCount} ${unitLabel} lengkap &amp; sehat</span>`}
        </td>
        <td class="cell-center">
          ${r.totalNeeded > 0
            ? `<button type="button" class="btn-cov-queue" data-cov-id="${escapeHtml(r.id)}">⚡ Antrekan ${r.totalNeeded}</button>`
            : `<span style="color:var(--text-muted); font-size:11px;">—</span>`}
        </td>
      </tr>`;
    }).join('');

    coverageTbody.querySelectorAll('.btn-cov-queue').forEach(btn => {
      btn.addEventListener('click', () => {
        const covId = btn.getAttribute('data-cov-id');
        const targetRow = kabCoverageRows.find(r => r.id === covId);
        if (!targetRow) return;
        const items = buildRetryItemsFromCoverageRows([targetRow]);
        if (items.length > 0) {
          openRetryModal(items, 'coverage');
        }
      });
    });
  }

  // Event Listeners Panel Kelengkapan Wilayah
  inputCoverageSearch?.addEventListener('input', (e) => {
    coverageSearchQuery = e.target.value.trim().toLowerCase();
    renderKabCoverageTable();
  });

  selectCoverageKab?.addEventListener('change', (e) => {
    coverageFilterKab = e.target.value;
    renderKabCoverageTable();
  });

  selectCoverageTable?.addEventListener('change', (e) => {
    coverageFilterTable = e.target.value;
    renderKabCoverageTable();
  });

  checkCoverageOnlyIncomplete?.addEventListener('change', (e) => {
    coverageOnlyIncomplete = e.target.checked;
    renderKabCoverageTable();
  });

  btnCoverageQueueAll?.addEventListener('click', () => {
    const items = buildRetryItemsFromCoverageRows(kabCoverageRows);
    if (items.length === 0) {
      showToast('Semua kabupaten & tabel sudah lengkap 100%!', 'success');
      return;
    }
    openRetryModal(items, 'coverage');
  });

  // ── 6B. Render & Interaksi Panel File 0 KB / Ukuran Kosong ─
  function renderZeroKbSection(alwaysShow = false) {
    if (!sectionZeroKb) return;

    if (!alwaysShow && zeroKbFiles.length === 0) {
      sectionZeroKb.style.display = 'none';
      return;
    }

    sectionZeroKb.style.display = 'block';
    const labelBatas = zeroKbThreshold === 0 ? '0 KB (0 Byte)' : `≤ ${formatFileSize(zeroKbThreshold)}`;
    if (zerokbSectionTitle) {
      zerokbSectionTitle.textContent = `⚠️ Deteksi File ${labelBatas} — Perlu Download Ulang`;
    }
    if (zerokbSectionDesc) {
      zerokbSectionDesc.textContent = !alwaysShow
        ? 'File 0 KB di bawah sudah otomatis masuk ke tombol "Download Ulang Semua" di atas. Gunakan panel ini untuk menghapus file 0 KB di disk atau mengantrekan 0 KB saja.'
        : 'Daftar file 0 KB yang ditemukan di seluruh folder dan subfolder. Anda dapat menghapusnya langsung dari disk atau mengantrekan 0 KB saja.';
    }
    if (zerokbBadgeCount) {
      zerokbBadgeCount.textContent = `${zeroKbFiles.length.toLocaleString('id-ID')} File`;
    }

    // Populate Filter Dropdowns
    if (selectZeroKbKab) {
      const kabSet = new Set(zeroKbFiles.map(z => formatTitle(z.pf.kab)).filter(Boolean));
      const sortedKabs = Array.from(kabSet).sort((a, b) => a.localeCompare(b));
      const prevKab = zeroKbFilterKab;
      selectZeroKbKab.innerHTML = '<option value="">Semua Kabupaten</option>' +
        sortedKabs.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
      if (sortedKabs.includes(prevKab)) selectZeroKbKab.value = prevKab;
      else zeroKbFilterKab = '';
    }

    if (selectZeroKbTable) {
      const tblSet = new Set(zeroKbFiles.map(z => z.pf.tableName).filter(Boolean));
      const sortedTbls = Array.from(tblSet).sort(naturalSortTables);
      const prevTbl = zeroKbFilterTable;
      selectZeroKbTable.innerHTML = '<option value="">Semua Tabel</option>' +
        sortedTbls.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
      if (sortedTbls.includes(prevTbl)) selectZeroKbTable.value = prevTbl;
      else zeroKbFilterTable = '';
    }

    // Render Insight Ringkasan 0 KB
    if (zerokbInsightCard) {
      if (zeroKbFiles.length === 0) {
        zerokbInsightCard.style.display = 'none';
      } else {
        zerokbInsightCard.style.display = 'block';
        const needList = zeroKbFiles.filter(z => !z.hasValidCopy);
        const needCount = needList.length;
        const uniqueNeedCount = buildRetryItemsFromZeroKb(needList).length;
        const dupValidCount = zeroKbFiles.length - needCount;
        const folderSet = new Set(zeroKbFiles.map(z => z.rootFolder));
        const byTable = {};
        const byKab = {};

        zeroKbFiles.forEach(z => {
          const t = z.pf.tableName || 'Lainnya';
          byTable[t] = (byTable[t] || 0) + 1;
          const k = formatTitle(z.pf.kab) || 'Tidak Terdeteksi';
          byKab[k] = (byKab[k] || 0) + 1;
        });

        if (zerokbInsightSummary) {
          const needSummaryHtml = needCount > uniqueNeedCount
            ? `<strong style="color:#DC2626;">${uniqueNeedCount.toLocaleString('id-ID')} antrean unik</strong> <span style="color:var(--text-secondary);">(${needCount.toLocaleString('id-ID')} file fisik di disk)</span>`
            : `<strong style="color:#DC2626;">${needCount.toLocaleString('id-ID')} file</strong>`;
          zerokbInsightSummary.innerHTML = `
            <div>Total file ${labelBatas}: <strong>${zeroKbFiles.length.toLocaleString('id-ID')} file</strong> di <strong>${folderSet.size} folder</strong></div>
            <div style="margin-top: 4px; line-height: 1.6;">
              • Perlu download ulang: ${needSummaryHtml}<br>
              • Sudah ada salinan sehat (&gt; batas): <strong style="color:#047857;">${dupValidCount.toLocaleString('id-ID')} file</strong>
            </div>
          `;
        }

        if (zerokbInsightTables) {
          const sortedT = Object.entries(byTable).sort((a, b) => b[1] - a[1]);
          zerokbInsightTables.innerHTML = sortedT.map(([tbl, count]) =>
            `<span class="insight-chip-table" data-ztbl="${escapeHtml(tbl)}" style="cursor:pointer;" title="Klik untuk memfilter tabel ${escapeHtml(tbl)}"><span>${escapeHtml(tbl)}:</span> <strong>${count} file</strong></span>`
          ).join('');
          zerokbInsightTables.querySelectorAll('[data-ztbl]').forEach(chip => {
            chip.addEventListener('click', () => {
              const tVal = chip.getAttribute('data-ztbl');
              if (selectZeroKbTable) {
                selectZeroKbTable.value = (zeroKbFilterTable === tVal) ? '' : tVal;
                zeroKbFilterTable = selectZeroKbTable.value;
                renderZeroKbTable();
              }
            });
          });
        }

        if (zerokbInsightKabs) {
          const sortedK = Object.entries(byKab).sort((a, b) => b[1] - a[1]);
          zerokbInsightKabs.innerHTML = sortedK.map(([kabName, count]) =>
            `<span class="insight-chip-kab" data-zkab="${escapeHtml(kabName)}" title="Klik untuk memfilter ${escapeHtml(kabName)}">📍 ${escapeHtml(kabName)}: <strong>${count} file</strong></span>`
          ).join('');
          zerokbInsightKabs.querySelectorAll('[data-zkab]').forEach(chip => {
            chip.addEventListener('click', () => {
              const kVal = chip.getAttribute('data-zkab');
              if (selectZeroKbKab) {
                selectZeroKbKab.value = (zeroKbFilterKab === kVal) ? '' : kVal;
                zeroKbFilterKab = selectZeroKbKab.value;
                renderZeroKbTable();
              }
            });
          });
        }
      }
    }

    // Selalu tampilkan tombol hapus langsung di disk selama ada file 0 KB
    const canDeleteDirectly = zeroKbFiles.some(z => Boolean(z.parentDirHandle));
    if (btnZeroKbDeleteDisk) {
      btnZeroKbDeleteDisk.style.display = zeroKbFiles.length > 0 ? 'inline-flex' : 'none';
    }
    if (zerokbDeleteHint) {
      if (zeroKbFiles.length === 0) {
        zerokbDeleteHint.textContent = '';
      } else if (canDeleteDirectly) {
        zerokbDeleteHint.textContent = '💡 Klik "🗑️ Hapus File 0 KB di Disk" untuk langsung menghapus file kosong yang tercentang dari komputer Anda.';
      } else {
        zerokbDeleteHint.textContent = '💡 Klik "🗑️ Hapus File 0 KB di Disk" (nanti Chrome meminta konfirmasi folder 1 kali) atau klik "Masukkan ke Antrean" dengan opsi Timpa Otomatis.';
      }
    }

    renderZeroKbTable();
  }

  function getFilteredZeroKbFiles() {
    return zeroKbFiles.filter(z => {
      if (zeroKbHideHasValid && z.hasValidCopy) return false;
      if (zeroKbFilterKab && formatTitle(z.pf.kab) !== zeroKbFilterKab) return false;
      if (zeroKbFilterTable && z.pf.tableName !== zeroKbFilterTable) return false;
      if (zeroKbFilterLevel && z.pf.fileLevel !== zeroKbFilterLevel) return false;
      if (zeroKbSearchQuery) {
        const hay = `${z.fileName} ${z.fullPath} ${z.pf.kab} ${z.pf.kec} ${z.pf.desa} ${z.pf.tableName} ${z.pf.locationCode}`.toLowerCase();
        if (!hay.includes(zeroKbSearchQuery)) return false;
      }
      return true;
    });
  }

  function updateZeroKbSelectionCounters() {
    const selectedFiles = zeroKbFiles.filter(z => z.selected);
    const uniqueQueueCount = buildRetryItemsFromZeroKb(selectedFiles).length;
    const filtered = getFilteredZeroKbFiles();
    const allFilteredSelected = filtered.length > 0 && filtered.every(z => z.selected);

    if (zerokbSelectAll) {
      zerokbSelectAll.checked = allFilteredSelected;
      zerokbSelectAll.indeterminate = !allFilteredSelected && filtered.some(z => z.selected);
    }
    if (zerokbSelectedCount) {
      zerokbSelectedCount.textContent = selectedFiles.length.toLocaleString('id-ID');
    }
    if (btnZeroKbQueueRetry) {
      btnZeroKbQueueRetry.disabled = selectedFiles.length === 0;
      if (selectedFiles.length === 0) {
        btnZeroKbQueueRetry.textContent = '⚡ Pilih File 0 KB Dulu';
        btnZeroKbQueueRetry.title = '';
      } else {
        btnZeroKbQueueRetry.textContent = `⚡ Antrekan 0 KB Saja (${uniqueQueueCount.toLocaleString('id-ID')})`;
        btnZeroKbQueueRetry.title = `Hanya memasukkan ${uniqueQueueCount} antrean unik file 0 KB (tanpa file yang belum ada di disk)`;
      }
    }
    if (btnZeroKbDeleteDisk) {
      btnZeroKbDeleteDisk.disabled = selectedFiles.length === 0;
      btnZeroKbDeleteDisk.textContent = `🗑️ Hapus ${selectedFiles.length.toLocaleString('id-ID')} File 0 KB di Disk`;
    }
  }

  function renderZeroKbTable() {
    if (!zerokbTbody) return;
    const filtered = getFilteredZeroKbFiles();

    if (zerokbTableInfo) {
      zerokbTableInfo.textContent = `Menampilkan ${filtered.length.toLocaleString('id-ID')} dari ${zeroKbFiles.length.toLocaleString('id-ID')} file bermasalah`;
    }

    if (filtered.length === 0) {
      zerokbTbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 36px; color: var(--text-muted);">
        ${zeroKbFiles.length === 0
          ? '✅ Tidak ditemukan file 0 KB / kosong di seluruh folder yang dipindai!'
          : 'Tidak ada file 0 KB yang cocok dengan filter / pencarian ini.'}
      </td></tr>`;
      updateZeroKbSelectionCounters();
      return;
    }

    const levelBadgeMap = {
      desa: '<span class="badge-level badge-level-desa">🏘️ Desa</span>',
      kec: '<span class="badge-level badge-level-kec">🏛️ Kecamatan</span>',
      kab: '<span class="badge-level badge-level-kab">🏙️ Kab/Kota</span>'
    };

    zerokbTbody.innerHTML = filtered.map((z, idx) => {
      const pf = z.pf;
      const kabText = formatTitle(pf.kab) || '-';
      const kecText = formatTitle(pf.kec) || '';
      const desaText = formatTitle(pf.desa) || '';
      let wilayahHtml = `<strong>${escapeHtml(kabText)}</strong>`;
      if (pf.fileLevel === 'desa') {
        wilayahHtml = `<strong>${escapeHtml(desaText || '-')}</strong><div style="font-size:11px; color:var(--text-secondary);">Kec. ${escapeHtml(kecText || '-')} • ${escapeHtml(kabText)}</div>`;
      } else if (pf.fileLevel === 'kec') {
        wilayahHtml = `<strong>${escapeHtml(kecText || '-')}</strong><div style="font-size:11px; color:var(--text-secondary);">${escapeHtml(kabText)}</div>`;
      }

      const periodInfo = [formatPeriodeLabel(pf.periode), pf.tahun && pf.tahun !== pf.periode ? pf.tahun : '', pf.tipe].filter(Boolean).join(' • ');
      const statusBadge = z.hasValidCopy
        ? '<span class="badge-copy-valid" title="Ada file salinan lain untuk wilayah & tabel ini yang ukurannya sehat (> batas)">✅ Ada Salinan Sehat</span>'
        : '<span class="badge-copy-missing" title="Belum ada salinan sehat — perlu didownload ulang">🔴 Perlu Download</span>';

      return `<tr class="${z.hasValidCopy ? 'zerokb-row-valid' : ''}">
        <td class="cell-center">
          <input type="checkbox" class="zerokb-row-check" data-id="${escapeHtml(z.id)}" ${z.selected ? 'checked' : ''} style="width:15px; height:15px; accent-color:#D97706; cursor:pointer;">
        </td>
        <td class="cell-center" style="color:var(--text-muted); font-size:11px;">${idx + 1}</td>
        <td>
          <div class="zerokb-file-name">${escapeHtml(z.fileName)}</div>
          <div class="zerokb-file-path" title="${escapeHtml(z.fullPath)}">📁 ${escapeHtml(z.fullPath)}</div>
        </td>
        <td class="cell-center"><span class="badge-size-zero">${formatFileSize(z.size)}</span></td>
        <td class="cell-center">${levelBadgeMap[pf.fileLevel] || levelBadgeMap.kec}</td>
        <td>${wilayahHtml}</td>
        <td>
          <div style="font-weight:700; color:var(--primary); font-size:12px;">${escapeHtml(pf.tableName || '-')}</div>
          <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(periodInfo || '-')}</div>
        </td>
        <td class="cell-center">${statusBadge}</td>
      </tr>`;
    }).join('');

    zerokbTbody.querySelectorAll('.zerokb-row-check').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const id = e.target.getAttribute('data-id');
        const target = zeroKbFiles.find(z => z.id === id);
        if (target) target.selected = e.target.checked;
        updateZeroKbSelectionCounters();
      });
    });

    updateZeroKbSelectionCounters();
  }

  // Event Listeners Panel 0 KB
  zerokbSelectAll?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    getFilteredZeroKbFiles().forEach(z => { z.selected = checked; });
    renderZeroKbTable();
  });

  zerokbHideHasValidCheck?.addEventListener('change', (e) => {
    zeroKbHideHasValid = e.target.checked;
    renderZeroKbTable();
  });

  inputZeroKbSearch?.addEventListener('input', (e) => {
    zeroKbSearchQuery = e.target.value.trim().toLowerCase();
    if (btnClearZeroKbSearch) btnClearZeroKbSearch.style.display = zeroKbSearchQuery ? 'block' : 'none';
    renderZeroKbTable();
  });

  btnClearZeroKbSearch?.addEventListener('click', () => {
    if (inputZeroKbSearch) inputZeroKbSearch.value = '';
    zeroKbSearchQuery = '';
    if (btnClearZeroKbSearch) btnClearZeroKbSearch.style.display = 'none';
    renderZeroKbTable();
  });

  selectZeroKbKab?.addEventListener('change', (e) => {
    zeroKbFilterKab = e.target.value;
    renderZeroKbTable();
  });

  selectZeroKbTable?.addEventListener('change', (e) => {
    zeroKbFilterTable = e.target.value;
    renderZeroKbTable();
  });

  selectZeroKbLevel?.addEventListener('change', (e) => {
    zeroKbFilterLevel = e.target.value;
    renderZeroKbTable();
  });

  btnZeroKbCopy?.addEventListener('click', () => {
    const list = getFilteredZeroKbFiles();
    if (list.length === 0) {
      showToast('Tidak ada file 0 KB untuk disalin.', 'info');
      return;
    }
    const lines = list.map((z, i) =>
      `${i + 1}. [${formatFileSize(z.size)}] ${z.fullPath} (${z.pf.tableName} | ${formatTitle(z.pf.kab)}${z.pf.kec ? ' - ' + formatTitle(z.pf.kec) : ''}${z.pf.desa ? ' - ' + formatTitle(z.pf.desa) : ''})`
    );
    const text = `Daftar ${list.length} File Bermasalah (≤ ${formatFileSize(zeroKbThreshold)}):\n` + lines.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      showToast(`${list.length} daftar file 0 KB berhasil disalin ke clipboard!`, 'success');
    });
  });

  btnZeroKbExportCsv?.addEventListener('click', () => {
    const list = getFilteredZeroKbFiles();
    if (list.length === 0) {
      showToast('Tidak ada file 0 KB untuk diekspor.', 'info');
      return;
    }
    const headers = ['No', 'Nama_File', 'Path_Folder', 'Ukuran_Byte', 'Tingkat', 'Kabupaten', 'Kecamatan', 'Desa', 'Tabel', 'Periode', 'Tahun', 'Tipe', 'Status_Salinan'];
    const rows = [headers];
    list.forEach((z, i) => {
      const pf = z.pf;
      rows.push([
        i + 1,
        `"${(z.fileName || '').replace(/"/g, '""')}"`,
        `"${(z.fullPath || '').replace(/"/g, '""')}"`,
        z.size,
        pf.fileLevel,
        `"${formatTitle(pf.kab).replace(/"/g, '""')}"`,
        `"${formatTitle(pf.kec).replace(/"/g, '""')}"`,
        `"${formatTitle(pf.desa).replace(/"/g, '""')}"`,
        pf.tableName || '',
        pf.periode || '',
        pf.tahun || '',
        pf.tipe || '',
        z.hasValidCopy ? 'ADA_SALINAN_SEHAT' : 'PERLU_DOWNLOAD_ULANG'
      ]);
    });
    const csvContent = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Audit_File_0KB_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Daftar file 0 KB (CSV) berhasil diunduh.', 'success');
  });

  async function resolveDirForRelativePath(rootHandle, fullPath) {
    const parts = String(fullPath || '').split(/[/\\]/).filter(Boolean);
    if (parts.length <= 1) return { dirHandle: rootHandle, fileName: parts[0] || '' };

    const fileName = parts[parts.length - 1];
    let dirParts = parts.slice(0, -1);

    // Dukung user memilih folder root maupun subfolder di dalamnya
    const rootIdx = dirParts.indexOf(rootHandle.name);
    if (rootIdx !== -1) {
      dirParts = dirParts.slice(rootIdx + 1);
    }

    let current = rootHandle;
    for (const seg of dirParts) {
      current = await current.getDirectoryHandle(seg);
    }
    return { dirHandle: current, fileName };
  }

  function closeDeleteModal() {
    if (modalConfirmDelete) modalConfirmDelete.style.display = 'none';
  }

  btnCloseDeleteModal?.addEventListener('click', closeDeleteModal);
  btnCancelDeleteModal?.addEventListener('click', closeDeleteModal);

  function openDeleteModal(mode, targets) {
    pendingDeleteMode = mode;
    pendingDeleteTargets = targets;

    const needsFallbackPicker = targets.some(t => !t.parentDirHandle);

    if (deleteModalTitle) {
      if (mode === 'duplicates') {
        deleteModalTitle.textContent = 'Hapus Salinan File Duplikat di Disk';
      } else if (mode === 'content_dup') {
        deleteModalTitle.textContent = 'Hapus File Tertukar / Isi Identik di Disk';
      } else if (mode === 'intruders') {
        deleteModalTitle.textContent = 'Hapus File Penyusup / Tabel Asing di Disk';
      } else {
        deleteModalTitle.textContent = 'Hapus Permanen File 0 KB di Disk';
      }
    }
    if (deleteModalDesc) {
      if (mode === 'duplicates') {
        deleteModalDesc.innerHTML = `Sistem akan menghapus <strong id="delete-modal-count" class="text-danger">${targets.length.toLocaleString('id-ID')}</strong> file <strong>salinan duplikat berlebih</strong> yang tercentang. <span style="color:#047857; font-weight:600;">1 file utama terbaik per wilayah tetap dipertahankan.</span>`;
      } else if (mode === 'content_dup') {
        deleteModalDesc.innerHTML = `Sistem akan menghapus <strong id="delete-modal-count" class="text-danger">${targets.length.toLocaleString('id-ID')}</strong> file yang terdeteksi <strong>isi-nya tertukar / identik</strong> dengan file lain. Disarankan mengantrekan download ulang agar file wilayah ini terunduh dengan benar.`;
      } else if (mode === 'intruders') {
        deleteModalDesc.innerHTML = `Sistem akan menghapus permanen <strong id="delete-modal-count" class="text-danger">${targets.length.toLocaleString('id-ID')}</strong> file <strong>penyusup / tabel lain</strong> dari folder di komputer Anda.`;
      } else {
        deleteModalDesc.innerHTML = `Sistem akan menghapus permanen <strong id="delete-modal-count" class="text-danger">${targets.length.toLocaleString('id-ID')}</strong> file berukuran 0 KB / kosong yang tercentang dari folder di komputer Anda.`;
      }
    } else if (deleteModalCount) {
      deleteModalCount.textContent = targets.length.toLocaleString('id-ID');
    }

    if (deleteModalPreview) {
      const top5 = targets.slice(0, 5).map((t, i) => `${i + 1}. ${t.fullPath}`);
      const extra = targets.length > 5 ? `<div style="margin-top:4px; color:var(--text-muted);">...dan ${(targets.length - 5).toLocaleString('id-ID')} file lainnya</div>` : '';
      deleteModalPreview.innerHTML = top5.map(line => `<div>${escapeHtml(line)}</div>`).join('') + extra;
    }
    if (deleteModalNote) {
      if (needsFallbackPicker) {
        deleteModalNote.innerHTML = `💡 Saat Anda menekan tombol merah di bawah, Chrome akan meminta Anda memilih folder induk (<code>${escapeHtml(targets[0].rootFolder)}</code>) 1 kali untuk izin hapus.`;
      } else if (mode === 'duplicates') {
        deleteModalNote.innerHTML = `🛡️ File utama terbaik (sehat &amp; ukuran terbesar) tidak masuk dalam daftar hapus dan akan tetap utuh di folder.`;
      } else if (mode === 'content_dup') {
        deleteModalNote.innerHTML = `💡 Setelah dihapus, Anda dapat menjalankan audit lagi atau mengantrekan download ulang agar seluruh wilayah terisi data yang benar.`;
      } else if (mode === 'intruders') {
        deleteModalNote.innerHTML = `💡 Setelah file penyusup dihapus, audit kelengkapan otomatis diperbarui sehingga hanya tabel target yang dihitung.`;
      } else {
        deleteModalNote.innerHTML = `💡 File terpilih siap dihapus permanen dari disk. Pastikan file yang dibutuhkan sudah masuk ke antrean download terlebih dahulu.`;
      }
    }
    if (deleteModalError) {
      deleteModalError.style.display = 'none';
      deleteModalError.textContent = '';
    }
    if (btnConfirmDeleteNow) {
      btnConfirmDeleteNow.disabled = false;
      btnConfirmDeleteNow.textContent = '🗑️ Ya, Hapus Permanen Sekarang';
    }
    if (modalConfirmDelete) modalConfirmDelete.style.display = 'flex';
  }

  btnZeroKbDeleteDisk?.addEventListener('click', () => {
    const targets = zeroKbFiles.filter(z => z.selected);
    if (targets.length === 0) {
      showToast('Centang minimal 1 file 0 KB yang ingin dihapus dari disk.', 'info');
      return;
    }
    openDeleteModal('zerokb', targets);
  });

  btnConfirmDeleteNow?.addEventListener('click', async () => {
    const targets = (pendingDeleteTargets && pendingDeleteTargets.length > 0)
      ? pendingDeleteTargets
      : (pendingDeleteMode === 'duplicates'
          ? duplicateExcessFiles.filter(d => d.selected)
          : (pendingDeleteMode === 'intruders'
              ? intruderFiles.filter(i => i.selected)
              : zeroKbFiles.filter(z => z.selected)));

    if (targets.length === 0) {
      closeDeleteModal();
      return;
    }

    if (deleteModalError) {
      deleteModalError.style.display = 'none';
      deleteModalError.textContent = '';
    }

    try {
      let fallbackRootHandle = null;
      const needsFallbackPicker = targets.some(t => !t.parentDirHandle || (pendingDeleteMode === 'duplicates' && !t.keptParentDirHandle));

      // Panggil API Chrome langsung dari event klik tombol ini (user gesture masih aktif, tanpa confirm()!)
      if (needsFallbackPicker) {
        if (typeof window.showDirectoryPicker !== 'function') {
          const msg = 'Browser Anda tidak mendukung penghapusan file langsung (File System Access API tidak tersedia).';
          if (deleteModalError) {
            deleteModalError.textContent = msg;
            deleteModalError.style.display = 'block';
          }
          showToast(msg, 'danger');
          return;
        }
        try {
          fallbackRootHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        } catch (pickErr) {
          if (pickErr && pickErr.name === 'AbortError') return;
          throw pickErr;
        }
      }

      // Cek izin readwrite dulu via queryPermission sebelum requestPermission
      const uniqueRoots = Array.from(new Set([
        ...targets.map(t => t.rootDirHandle).filter(Boolean),
        ...(fallbackRootHandle ? [fallbackRootHandle] : [])
      ]));

      for (const rootHandle of uniqueRoots) {
        let perm = 'granted';
        if (typeof rootHandle.queryPermission === 'function') {
          perm = await rootHandle.queryPermission({ mode: 'readwrite' });
        }
        if (perm !== 'granted' && typeof rootHandle.requestPermission === 'function') {
          perm = await rootHandle.requestPermission({ mode: 'readwrite' });
        }
        if (perm !== 'granted') {
          const msg = 'Izin akses hapus (Edit files) tidak diberikan. Silakan klik "Ya, Hapus Permanen Sekarang" lagi lalu klik "Edit files / Izinkan".';
          if (deleteModalError) {
            deleteModalError.textContent = msg;
            deleteModalError.style.display = 'block';
          }
          showToast(msg, 'danger');
          return;
        }
      }

      btnConfirmDeleteNow.disabled = true;
      btnConfirmDeleteNow.textContent = '⏳ Menghapus file di disk...';

      let deletedCount = 0;
      let skippedMismatch = 0;
      let lastErrorMsg = '';
      const deletedPathSet = new Set();

      for (const t of targets) {
        try {
          let dirHandle = t.parentDirHandle;
          let targetFileName = t.fileHandleName || t.fileName;

          if (!dirHandle && fallbackRootHandle) {
            const resolved = await resolveDirForRelativePath(fallbackRootHandle, t.fullPath);
            dirHandle = resolved.dirHandle;
            targetFileName = resolved.fileName;
          }
          if (!dirHandle || !targetFileName) continue;

          if (pendingDeleteMode === 'duplicates') {
            // Pengaman ekstra: jangan pernah hapus jika path sama dengan file utama yang disimpan
            if (t.keptPath && t.fullPath === t.keptPath) {
              skippedMismatch++;
              continue;
            }
            // Verifikasi bahwa file utama (keptFile) benar-benar masih ada di disk sebelum menghapus duplikatnya
            let keptDirHandle = t.keptParentDirHandle;
            let keptName = t.keptFileHandleName || t.keptFileName;
            if (!keptDirHandle && fallbackRootHandle && t.keptPath) {
              const resolvedKept = await resolveDirForRelativePath(fallbackRootHandle, t.keptPath);
              keptDirHandle = resolvedKept.dirHandle;
              keptName = resolvedKept.fileName;
            }
            if (keptDirHandle && keptName && typeof keptDirHandle.getFileHandle === 'function') {
              await keptDirHandle.getFileHandle(keptName);
            }
          } else if (pendingDeleteMode === 'content_dup') {
            // Jangan hapus jika path ini ternyata file yang cocok (aman)
            if (t.matchedSafePath && t.fullPath === t.matchedSafePath) {
              skippedMismatch++;
              continue;
            }
          } else if (pendingDeleteMode === 'intruders') {
            // File penyusup / tabel asing berukuran normal (> 0 KB), lanjutkan penghapusan
          } else {
            // Mode 0 KB: verifikasi ulang ukuran file sebelum hapus agar tidak salah hapus file sehat
            if (typeof dirHandle.getFileHandle === 'function') {
              const fh = await dirHandle.getFileHandle(targetFileName);
              const liveFile = await fh.getFile();
              if (liveFile.size > zeroKbThreshold) {
                skippedMismatch++;
                continue;
              }
            }
          }

          await dirHandle.removeEntry(targetFileName);
          deletedCount++;
          deletedPathSet.add(t.fullPath);
        } catch (err) {
          lastErrorMsg = err?.message || String(err);
          console.warn('[Audit] Gagal hapus file:', t.fullPath, err);
        }
      }

      if (deletedCount > 0) {
        closeDeleteModal();
        pendingDeleteTargets = [];
        rawSpreadsheetFiles = rawSpreadsheetFiles.filter(f => {
          const p = f.customRelativePath || f.webkitRelativePath || f.name;
          return !deletedPathSet.has(p);
        });
        rebuildScannedFoldersSummary();
        evaluateAudit();
        const itemLabel = pendingDeleteMode === 'duplicates'
          ? 'salinan duplikat'
          : (pendingDeleteMode === 'content_dup'
              ? 'file isi tertukar'
              : (pendingDeleteMode === 'intruders' ? 'file penyusup / tabel asing' : 'file 0 KB'));
        const extraMsg = skippedMismatch > 0 ? ` (${skippedMismatch} dilewati demi keamanan)` : '';
        showToast(`🗑️ Berhasil menghapus ${deletedCount.toLocaleString('id-ID')} ${itemLabel} dari disk!${extraMsg}`, 'success');
      } else {
        const errDetail = lastErrorMsg
          ? `Gagal menghapus file: ${lastErrorMsg}. Jika folder berada di area sistem/iCloud/Downloads yang dibatasi Chrome, coba pilih subfoldernya langsung atau pindahkan folder ke lokasi lain.`
          : 'Tidak ada file yang berhasil dihapus. Pastikan folder yang dipilih cocok dengan folder hasil scan.';
        if (deleteModalError) {
          deleteModalError.textContent = errDetail;
          deleteModalError.style.display = 'block';
        }
        showToast('Gagal menghapus file di disk. Lihat pesan di dialog.', 'danger');
      }
    } catch (err) {
      const msg = (err && (err.name === 'SecurityError' || err.name === 'NotAllowedError'))
        ? `Akses ditolak oleh Chrome (${err.message}). Chrome membatasi izin tulis untuk folder sistem utama (misal root Downloads/Desktop/iCloud). Pindahkan atau pilih subfoldernya langsung (misal folder tabel/kabupaten).`
        : `Gagal menghapus file: ${err.message}`;
      if (deleteModalError) {
        deleteModalError.textContent = msg;
        deleteModalError.style.display = 'block';
      }
      console.error('[Audit] Error hapus file 0 KB:', err);
      showToast('Gagal menghapus file: ' + err.message, 'danger');
    } finally {
      if (btnConfirmDeleteNow) {
        btnConfirmDeleteNow.disabled = false;
        btnConfirmDeleteNow.textContent = '🗑️ Ya, Hapus Permanen Sekarang';
      }
    }
  });

  btnZeroKbQueueRetry?.addEventListener('click', () => {
    const retryItems = buildRetryItemsFromZeroKb();
    if (retryItems.length === 0) {
      showToast('Centang minimal 1 file 0 KB yang ingin dimasukkan ke antrean download.', 'info');
      return;
    }
    openRetryModal(retryItems, 'zerokb');
  });

  // ── 6C. Render & Interaksi Panel File Duplikat / Dobel Download ─
  function renderDuplicatesSection() {
    if (!sectionDuplicates) return;

    if (duplicateExcessFiles.length === 0) {
      sectionDuplicates.style.display = 'none';
      return;
    }

    sectionDuplicates.style.display = 'block';
    if (dupSectionTitle) {
      dupSectionTitle.textContent = `♊ Deteksi File Duplikat / Dobel Download (${duplicateGroups.length} Wilayah/Tabel)`;
    }
    if (dupBadgeCount) {
      dupBadgeCount.textContent = `${duplicateExcessFiles.length.toLocaleString('id-ID')} Salinan Berlebih`;
    }

    if (selectDupKab) {
      const kabSet = new Set(duplicateExcessFiles.map(d => formatTitle(d.pf.kab)).filter(Boolean));
      const sortedKabs = Array.from(kabSet).sort((a, b) => a.localeCompare(b));
      const prevKab = dupFilterKab;
      selectDupKab.innerHTML = '<option value="">Semua Kabupaten</option>' +
        sortedKabs.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
      if (sortedKabs.includes(prevKab)) selectDupKab.value = prevKab;
      else dupFilterKab = '';
    }

    if (selectDupTable) {
      const tblSet = new Set(duplicateExcessFiles.map(d => d.pf.tableName).filter(Boolean));
      const sortedTbls = Array.from(tblSet).sort(naturalSortTables);
      const prevTbl = dupFilterTable;
      selectDupTable.innerHTML = '<option value="">Semua Tabel</option>' +
        sortedTbls.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
      if (sortedTbls.includes(prevTbl)) selectDupTable.value = prevTbl;
      else dupFilterTable = '';
    }

    renderDuplicatesTable();
  }

  function getFilteredDuplicateFiles() {
    return duplicateExcessFiles.filter(d => {
      if (dupFilterKab && formatTitle(d.pf.kab) !== dupFilterKab) return false;
      if (dupFilterTable && d.pf.tableName !== dupFilterTable) return false;
      if (dupSearchQuery) {
        const hay = `${d.fileName} ${d.fullPath} ${d.keptFileName} ${d.keptPath} ${d.pf.kab} ${d.pf.kec} ${d.pf.desa} ${d.pf.tableName}`.toLowerCase();
        if (!hay.includes(dupSearchQuery)) return false;
      }
      return true;
    });
  }

  function updateDupSelectionCounters() {
    const selectedDups = duplicateExcessFiles.filter(d => d.selected);
    const filtered = getFilteredDuplicateFiles();
    const allFilteredSelected = filtered.length > 0 && filtered.every(d => d.selected);

    if (dupSelectAll) {
      dupSelectAll.checked = allFilteredSelected;
      dupSelectAll.indeterminate = !allFilteredSelected && filtered.some(d => d.selected);
    }
    if (dupSelectedCount) {
      dupSelectedCount.textContent = selectedDups.length.toLocaleString('id-ID');
    }
    if (btnDupDeleteDisk) {
      btnDupDeleteDisk.disabled = selectedDups.length === 0;
      btnDupDeleteDisk.textContent = `🗑️ Hapus ${selectedDups.length.toLocaleString('id-ID')} Salinan Duplikat di Disk`;
    }
  }

  function renderDuplicatesTable() {
    if (!dupTbody) return;
    const filtered = getFilteredDuplicateFiles();

    if (dupTableInfo) {
      dupTableInfo.textContent = `Menampilkan ${filtered.length.toLocaleString('id-ID')} dari ${duplicateExcessFiles.length.toLocaleString('id-ID')} salinan duplikat (${duplicateGroups.length} grup)`;
    }

    if (filtered.length === 0) {
      dupTbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 30px; color: var(--text-muted);">
        Tidak ada file duplikat yang cocok dengan filter / pencarian ini.
      </td></tr>`;
      updateDupSelectionCounters();
      return;
    }

    dupTbody.innerHTML = filtered.map((d, idx) => {
      const pf = d.pf;
      const kabText = formatTitle(pf.kab) || '-';
      const kecText = formatTitle(pf.kec) || '';
      const desaText = formatTitle(pf.desa) || '';
      let wilayahHtml = `<strong>${escapeHtml(kabText)}</strong>`;
      if (pf.fileLevel === 'desa') {
        wilayahHtml = `<strong>${escapeHtml(desaText || '-')}</strong><div style="font-size:11px; color:var(--text-secondary);">Kec. ${escapeHtml(kecText || '-')} • ${escapeHtml(kabText)}</div>`;
      } else if (pf.fileLevel === 'kec') {
        wilayahHtml = `<strong>${escapeHtml(kecText || '-')}</strong><div style="font-size:11px; color:var(--text-secondary);">${escapeHtml(kabText)}</div>`;
      }
      const periodInfo = [formatPeriodeLabel(pf.periode), pf.tahun && pf.tahun !== pf.periode ? pf.tahun : '', pf.tipe].filter(Boolean).join(' • ');

      return `<tr>
        <td class="cell-center">
          <input type="checkbox" class="dup-row-check" data-id="${escapeHtml(d.id)}" ${d.selected ? 'checked' : ''} style="width:15px; height:15px; accent-color:#4F46E5; cursor:pointer;">
        </td>
        <td class="cell-center" style="color:var(--text-muted); font-size:11px;">${idx + 1}</td>
        <td>
          <div class="zerokb-file-name">${escapeHtml(d.fileName)}</div>
          <div class="zerokb-file-path" title="${escapeHtml(d.fullPath)}">📁 ${escapeHtml(d.fullPath)}</div>
        </td>
        <td class="cell-center"><span style="font-family:'JetBrains Mono', monospace; font-size:11px; font-weight:600; color:var(--text-secondary);">${formatFileSize(d.size)}</span></td>
        <td>${wilayahHtml}</td>
        <td>
          <div style="font-weight:700; color:var(--primary); font-size:12px;">${escapeHtml(pf.tableName || '-')}</div>
          <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(periodInfo || '-')}</div>
        </td>
        <td>
          <div class="dup-kept-ref">
            <strong>✅ ${escapeHtml(d.keptFileName)}</strong> (${formatFileSize(d.keptSize)})
            <div style="font-size:10px; opacity:0.85; margin-top:2px;">📁 ${escapeHtml(d.keptPath)}</div>
          </div>
        </td>
      </tr>`;
    }).join('');

    dupTbody.querySelectorAll('.dup-row-check').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const id = e.target.getAttribute('data-id');
        const target = duplicateExcessFiles.find(d => d.id === id);
        if (target) target.selected = e.target.checked;
        updateDupSelectionCounters();
      });
    });

    updateDupSelectionCounters();
  }

  dupSelectAll?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    getFilteredDuplicateFiles().forEach(d => { d.selected = checked; });
    renderDuplicatesTable();
  });

  inputDupSearch?.addEventListener('input', (e) => {
    dupSearchQuery = e.target.value.trim().toLowerCase();
    renderDuplicatesTable();
  });

  selectDupKab?.addEventListener('change', (e) => {
    dupFilterKab = e.target.value;
    renderDuplicatesTable();
  });

  selectDupTable?.addEventListener('change', (e) => {
    dupFilterTable = e.target.value;
    renderDuplicatesTable();
  });

  btnDupCopy?.addEventListener('click', () => {
    const list = getFilteredDuplicateFiles();
    if (list.length === 0) {
      showToast('Tidak ada file duplikat untuk disalin.', 'info');
      return;
    }
    const lines = list.map((d, i) =>
      `${i + 1}. [DUPLIKAT ${formatFileSize(d.size)}] ${d.fullPath}  -->  (Disimpan: ${d.keptPath})`
    );
    const text = `Daftar ${list.length} Salinan File Duplikat (${duplicateGroups.length} grup):\n` + lines.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      showToast(`${list.length} daftar file duplikat berhasil disalin ke clipboard!`, 'success');
    });
  });

  btnDupDeleteDisk?.addEventListener('click', () => {
    const targets = duplicateExcessFiles.filter(d => d.selected);
    if (targets.length === 0) {
      showToast('Centang minimal 1 salinan duplikat yang ingin dihapus.', 'info');
      return;
    }
    openDeleteModal('duplicates', targets);
  });

  // ── 6C-2. Render & Interaksi Panel File Penyusup / Tabel Asing ─
  function renderIntruderSection() {
    if (!sectionIntruderFiles) return;

    if (intruderFiles.length === 0) {
      sectionIntruderFiles.style.display = 'none';
      return;
    }

    sectionIntruderFiles.style.display = 'block';
    const intruderTableTypes = new Set(intruderFiles.map(i => i.fileTable).filter(Boolean));
    if (intruderSectionTitle) {
      intruderSectionTitle.textContent = `🕵️ Deteksi File Penyusup / Tabel Asing (${intruderFiles.length.toLocaleString('id-ID')} File)`;
    }
    if (intruderBadgeCount) {
      intruderBadgeCount.textContent = `${intruderFiles.length.toLocaleString('id-ID')} Penyusup (${intruderTableTypes.size} Tabel)`;
    }

    if (selectIntruderTable) {
      const sortedTbls = Array.from(intruderTableTypes).sort(naturalSortTables);
      const prevTbl = intruderFilterTable;
      selectIntruderTable.innerHTML = '<option value="">Semua Tabel Penyusup</option>' +
        sortedTbls.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
      if (sortedTbls.includes(prevTbl)) selectIntruderTable.value = prevTbl;
      else intruderFilterTable = '';
    }

    if (selectIntruderExpected) {
      const expSet = new Set(intruderFiles.map(i => i.expectedTable).filter(Boolean));
      const sortedExp = Array.from(expSet).sort(naturalSortTables);
      const prevExp = intruderFilterExpected;
      selectIntruderExpected.innerHTML = '<option value="">Semua Folder Target</option>' +
        sortedExp.map(t => `<option value="${escapeHtml(t)}">Folder ${escapeHtml(t)}</option>`).join('');
      if (sortedExp.includes(prevExp)) selectIntruderExpected.value = prevExp;
      else intruderFilterExpected = '';
    }

    renderIntruderTable();
  }

  function getFilteredIntruderFiles() {
    return intruderFiles.filter(item => {
      if (intruderFilterTable && item.fileTable !== intruderFilterTable) return false;
      if (intruderFilterExpected && item.expectedTable !== intruderFilterExpected) return false;
      if (intruderSearchQuery) {
        const hay = `${item.fileName} ${item.fullPath} ${item.fileTable} ${item.expectedTable} ${item.expectedFolder} ${item.pf.kab} ${item.pf.kec} ${item.pf.desa}`.toLowerCase();
        if (!hay.includes(intruderSearchQuery)) return false;
      }
      return true;
    });
  }

  function updateIntruderSelectionCounters() {
    const selectedIntruders = intruderFiles.filter(i => i.selected);
    const filtered = getFilteredIntruderFiles();
    const allFilteredSelected = filtered.length > 0 && filtered.every(i => i.selected);

    if (intruderSelectAll) {
      intruderSelectAll.checked = allFilteredSelected;
      intruderSelectAll.indeterminate = !allFilteredSelected && filtered.some(i => i.selected);
    }
    if (intruderSelectedCount) {
      intruderSelectedCount.textContent = selectedIntruders.length.toLocaleString('id-ID');
    }
    if (btnIntruderDeleteDisk) {
      btnIntruderDeleteDisk.disabled = selectedIntruders.length === 0;
      btnIntruderDeleteDisk.textContent = `🗑️ Hapus ${selectedIntruders.length.toLocaleString('id-ID')} File Penyusup di Disk`;
    }
  }

  function renderIntruderTable() {
    if (!intruderTbody) return;
    const filtered = getFilteredIntruderFiles();

    if (intruderTableInfo) {
      intruderTableInfo.textContent = `Menampilkan ${filtered.length.toLocaleString('id-ID')} dari ${intruderFiles.length.toLocaleString('id-ID')} file penyusup`;
    }

    if (filtered.length === 0) {
      intruderTbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 30px; color: var(--text-muted);">
        Tidak ada file penyusup yang cocok dengan filter / pencarian ini.
      </td></tr>`;
      updateIntruderSelectionCounters();
      return;
    }

    intruderTbody.innerHTML = filtered.map((item, idx) => {
      const pf = item.pf;
      const wilayahSub = [
        pf.desa ? `Desa ${formatTitle(pf.desa)}` : '',
        pf.kec ? `Kec. ${formatTitle(pf.kec)}` : '',
        pf.kab ? formatTitle(pf.kab) : ''
      ].filter(Boolean).join(' • ');

      return `<tr>
        <td class="cell-center">
          <input type="checkbox" class="intruder-row-check" data-id="${escapeHtml(item.id)}" ${item.selected ? 'checked' : ''} style="width:15px; height:15px; accent-color:#EA580C; cursor:pointer;">
        </td>
        <td class="cell-center" style="color:var(--text-muted); font-size:11px;">${idx + 1}</td>
        <td>
          <div class="zerokb-file-name">${escapeHtml(item.fileName)}</div>
          <div class="zerokb-file-path" title="${escapeHtml(item.fullPath)}">📁 ${escapeHtml(item.fullPath)}</div>
          ${wilayahSub ? `<div style="font-size:10.5px; color:var(--text-muted); margin-top:2px;">📍 ${escapeHtml(wilayahSub)}</div>` : ''}
        </td>
        <td class="cell-center"><span style="font-family:'JetBrains Mono', monospace; font-size:11px; font-weight:600; color:var(--text-secondary);">${formatFileSize(item.size)}</span></td>
        <td class="cell-center"><span class="badge-table-intruder">${escapeHtml(item.fileTable)}</span></td>
        <td class="cell-center"><span class="badge-table-expected">${escapeHtml(item.expectedTable)}</span></td>
        <td style="font-size:12px; color:var(--text-secondary); line-height:1.4;">${escapeHtml(item.reasonText)}</td>
      </tr>`;
    }).join('');

    intruderTbody.querySelectorAll('.intruder-row-check').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const id = e.target.getAttribute('data-id');
        const target = intruderFiles.find(i => i.id === id);
        if (target) target.selected = e.target.checked;
        updateIntruderSelectionCounters();
      });
    });

    updateIntruderSelectionCounters();
  }

  intruderSelectAll?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    getFilteredIntruderFiles().forEach(i => { i.selected = checked; });
    renderIntruderTable();
  });

  inputIntruderSearch?.addEventListener('input', (e) => {
    intruderSearchQuery = e.target.value.trim().toLowerCase();
    renderIntruderTable();
  });

  selectIntruderTable?.addEventListener('change', (e) => {
    intruderFilterTable = e.target.value;
    renderIntruderTable();
  });

  selectIntruderExpected?.addEventListener('change', (e) => {
    intruderFilterExpected = e.target.value;
    renderIntruderTable();
  });

  btnIntruderCopy?.addEventListener('click', () => {
    const list = getFilteredIntruderFiles();
    if (list.length === 0) {
      showToast('Tidak ada file penyusup untuk disalin.', 'info');
      return;
    }
    const lines = list.map((item, i) =>
      `${i + 1}. [${item.fileTable} di folder ${item.expectedTable}] ${item.fullPath} — ${item.reasonText}`
    );
    const text = `Daftar ${list.length} File Penyusup / Tabel Asing:\n` + lines.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      showToast(`${list.length} daftar file penyusup berhasil disalin ke clipboard!`, 'success');
    });
  });

  btnIntruderDeleteDisk?.addEventListener('click', () => {
    const targets = intruderFiles.filter(i => i.selected);
    if (targets.length === 0) {
      showToast('Centang minimal 1 file penyusup yang ingin dihapus.', 'info');
      return;
    }
    openDeleteModal('intruders', targets);
  });

  // ── 6D. Cek Isi File Identik (Nama Beda, Isi Sama / Tertukar) ──
  function parseZipCentralDirectory(u8) {
    if (!u8 || u8.length < 22) return null;
    // Cari End of Central Directory signature PK\x05\x06 (0x06054b50)
    const minOff = Math.max(0, u8.length - 65557);
    let eocdPos = -1;
    for (let i = u8.length - 22; i >= minOff; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) return null;

    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const entryCount = view.getUint16(eocdPos + 10, true);
    const cdSize = view.getUint32(eocdPos + 12, true);
    const cdOffsetAbs = view.getUint32(eocdPos + 16, true);
    // Offset relative to this slice (because u8 may be tail slice OR full buffer)
    const cdRelPos = eocdPos - cdSize;
    if (cdRelPos < 0 || cdRelPos + cdSize > eocdPos) return null;

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const entries = [];
    let pos = cdRelPos;
    for (let i = 0; i < entryCount && pos + 46 <= eocdPos; i++) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(pos + 10, true);
      const crc32 = view.getUint32(pos + 16, true).toString(16).padStart(8, '0');
      const compSize = view.getUint32(pos + 20, true);
      const uncompSize = view.getUint32(pos + 24, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commLen = view.getUint16(pos + 32, true);
      const localHeaderOffset = view.getUint32(pos + 42, true);
      const nameBytes = u8.subarray(pos + 46, pos + 46 + nameLen);
      const name = decoder.decode(nameBytes);
      entries.push({ name, compMethod, crc32, compSize, uncompSize, localHeaderOffset });
      pos += 46 + nameLen + extraLen + commLen;
    }
    return { cdOffsetAbs, entries };
  }

  async function computeFileContentFingerprint(file) {
    if (!file || typeof file.slice !== 'function' || typeof file.size !== 'number') return '';
    try {
      const headBuf = await file.slice(0, 4).arrayBuffer();
      const h = new Uint8Array(headBuf);
      const isZip = (h.length >= 4 && h[0] === 0x50 && h[1] === 0x4b && h[2] === 0x03 && h[3] === 0x04);

      if (isZip) {
        // Baca maks 65 KB terakhir untuk mengekstrak Central Directory ZIP tanpa dekompresi
        const tailLen = Math.min(file.size, 65558);
        const tailBuf = await file.slice(file.size - tailLen, file.size).arrayBuffer();
        let parsed = parseZipCentralDirectory(new Uint8Array(tailBuf));

        // Jika Central Directory lebih besar dari 65 KB, baca penuh sebagai fallback
        if (!parsed && file.size > tailLen && file.size <= 25 * 1024 * 1024) {
          const fullBuf = await file.arrayBuffer();
          parsed = parseZipCentralDirectory(new Uint8Array(fullBuf));
        }

        if (parsed && parsed.entries.length > 0) {
          // Hanya gunakan entri isi tabel Excel (abaikan docProps/core.xml yang berisi timestamp export!)
          const dataEntries = parsed.entries
            .filter(e => /^xl\/(worksheets\/.*\.xml|sharedStrings\.xml)$/i.test(e.name))
            .sort((a, b) => a.name.localeCompare(b.name));

          const targetEntries = dataEntries.length > 0
            ? dataEntries
            : parsed.entries.filter(e => !/^docProps\//i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));

          if (targetEntries.length > 0) {
            return 'XLSX|' + targetEntries.map(e => `${e.name}:${e.crc32}:${e.uncompSize}`).join('|');
          }
        }
      }

      // Non-ZIP (.xls HTML/BIFF atau .csv): hitung SHA-256 isi file
      if (file.size <= 25 * 1024 * 1024 && globalThis.crypto && globalThis.crypto.subtle) {
        const buf = await file.arrayBuffer();
        const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
        const bytes = new Uint8Array(digest);
        let hex = '';
        for (let i = 0; i < bytes.length; i++) {
          hex += bytes[i].toString(16).padStart(2, '0');
        }
        return `RAW|${file.size}|${hex}`;
      }
    } catch (err) {
      console.warn('[Audit] Gagal menghitung sidik jari file:', file.name, err);
    }
    return '';
  }

  async function inflateRawStream(u8) {
    if (typeof DecompressionStream !== 'function') return null;
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(u8);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let totalLen = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        totalLen += value.length;
        if (totalLen > 512 * 1024) {
          reader.cancel().catch(() => {});
          break;
        }
      }
    }
    const out = new Uint8Array(totalLen);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
  }

  async function extractExcelInnerText(file) {
    try {
      const headBuf = await file.slice(0, 4).arrayBuffer();
      const h = new Uint8Array(headBuf);
      const isZip = (h.length >= 4 && h[0] === 0x50 && h[1] === 0x4b && h[2] === 0x03 && h[3] === 0x04);
      const decoder = new TextDecoder('utf-8', { fatal: false });

      if (isZip) {
        const tailLen = Math.min(file.size, 65558);
        const tailBuf = await file.slice(file.size - tailLen, file.size).arrayBuffer();
        let parsed = parseZipCentralDirectory(new Uint8Array(tailBuf));
        if (!parsed && file.size > tailLen && file.size <= 25 * 1024 * 1024) {
          const fullBuf = await file.arrayBuffer();
          parsed = parseZipCentralDirectory(new Uint8Array(fullBuf));
        }
        if (!parsed) return '';

        const xmlTargets = parsed.entries.filter(e =>
          /^xl\/(sharedStrings\.xml|worksheets\/sheet1\.xml)$/i.test(e.name)
        );
        const texts = [];

        for (const ent of xmlTargets) {
          if (ent.compSize <= 0 || ent.compSize > 2 * 1024 * 1024) continue;
          const lhBuf = await file.slice(ent.localHeaderOffset, ent.localHeaderOffset + 30).arrayBuffer();
          if (lhBuf.byteLength < 30) continue;
          const lhView = new DataView(lhBuf);
          if (lhView.getUint32(0, true) !== 0x04034b50) continue;
          const fnLen = lhView.getUint16(26, true);
          const exLen = lhView.getUint16(28, true);
          const dataStart = ent.localHeaderOffset + 30 + fnLen + exLen;
          const compBuf = await file.slice(dataStart, dataStart + ent.compSize).arrayBuffer();
          const compU8 = new Uint8Array(compBuf);

          let rawU8 = null;
          if (ent.compMethod === 0) {
            rawU8 = compU8;
          } else if (ent.compMethod === 8) {
            rawU8 = await inflateRawStream(compU8).catch(() => null);
          }
          if (!rawU8) continue;

          const xmlStr = decoder.decode(rawU8.subarray(0, 180 * 1024));
          // Ambil nilai teks di dalam tag <t> (sharedStrings / inlineStr) atau fallback strip XML tags
          const tMatches = [];
          const tRegex = /<t[^>]*>([\s\S]*?)<\/t>/gi;
          let tm;
          while ((tm = tRegex.exec(xmlStr)) !== null && tMatches.length < 400) {
            const val = decodeXmlEntities(tm[1]).trim();
            if (val) tMatches.push(val);
          }
          if (tMatches.length > 0) {
            texts.push(tMatches.join(' '));
          } else {
            const stripped = decodeXmlEntities(xmlStr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
            if (stripped) texts.push(stripped.slice(0, 4000));
          }
        }
        return texts.join(' ').replace(/\s+/g, ' ').trim();
      }

      // Non-ZIP (.xls HTML/XML atau .csv)
      const sliceBuf = await file.slice(0, Math.min(file.size, 150 * 1024)).arrayBuffer();
      const rawText = decoder.decode(new Uint8Array(sliceBuf));
      return decodeXmlEntities(rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
    } catch (err) {
      console.warn('[Audit] Gagal ekstrak teks isi Excel:', file?.name, err);
      return '';
    }
  }

  function getEntityTargetNameForMatch(pf) {
    if (pf.fileLevel === 'desa' && pf.desa) return cleanKey(pf.desa);
    if (pf.fileLevel === 'kec' && pf.kec) return cleanKey(pf.kec);
    if (pf.fileLevel === 'kab' && pf.kab) return cleanKey(pf.kab);
    return cleanKey(pf.kec || pf.desa || pf.kab || '');
  }

  async function runContentAuditAsync() {
    const myRunId = ++contentAuditRunId;
    const healthyFiles = parsedFiles.filter(pf => !pf.isZeroKb && pf.file && pf.file.size > zeroKbThreshold);

    if (healthyFiles.length < 2) {
      if (btnContentAuditStatus) {
        btnContentAuditStatus.classList.remove('has-findings');
        btnContentAuditStatus.textContent = '✅ Isi File Aman';
      }
      return;
    }

    if (btnContentAuditStatus) {
      btnContentAuditStatus.classList.remove('has-findings');
      btnContentAuditStatus.textContent = `🔬 Cek isi: 0/${healthyFiles.length.toLocaleString('id-ID')}`;
    }

    const hashBuckets = new Map();
    const BATCH_SIZE = 40;

    for (let i = 0; i < healthyFiles.length; i += BATCH_SIZE) {
      if (myRunId !== contentAuditRunId) return; // Dibatalkan karena scan baru
      const batch = healthyFiles.slice(i, i + BATCH_SIZE);
      const hashes = await Promise.all(batch.map(pf => computeFileContentFingerprint(pf.file)));
      if (myRunId !== contentAuditRunId) return;

      batch.forEach((pf, idx) => {
        const hash = hashes[idx];
        if (!hash) return;
        pf.contentHash = hash;
        if (!hashBuckets.has(hash)) hashBuckets.set(hash, []);
        hashBuckets.get(hash).push(pf);
      });

      if (btnContentAuditStatus) {
        const done = Math.min(i + BATCH_SIZE, healthyFiles.length);
        btnContentAuditStatus.textContent = `🔬 Cek isi: ${done.toLocaleString('id-ID')}/${healthyFiles.length.toLocaleString('id-ID')}`;
      }
      await new Promise(r => setTimeout(r, 0));
    }

    if (myRunId !== contentAuditRunId) return;

    // Cari grup yang punya >= 2 wilayah berbeda (nama beda, isi sama!)
    const candidateGroups = [];
    for (const [hash, files] of hashBuckets.entries()) {
      if (files.length < 2) continue;
      const distinctSigs = new Set(files.map(f => f.signature));
      if (distinctSigs.size < 2) continue; // Kalau namanya sama, sudah ditangani panel Duplikat
      candidateGroups.push({ hash, files });
    }

    const builtGroups = [];
    const builtItems = [];
    const nextSwappedPaths = new Set();

    let groupCounter = 0;
    let itemCounter = 0;

    for (const cg of candidateGroups) {
      if (myRunId !== contentAuditRunId) return;
      groupCounter++;

      // Ekstrak isi teks dari 1 contoh file (karena seluruh file di grup isinya identik!)
      let innerText = '';
      for (const pf of cg.files) {
        innerText = await extractExcelInnerText(pf.file);
        if (innerText) break;
      }
      if (myRunId !== contentAuditRunId) return;

      const innerKey = cleanKey(innerText);
      const snippet = innerText ? innerText.slice(0, 140) + (innerText.length > 140 ? '…' : '') : '';

      // Cek file mana yang namanya cocok dengan teks di dalam Excel
      const matchFlags = cg.files.map(pf => {
        const targetKey = getEntityTargetNameForMatch(pf);
        return Boolean(targetKey && targetKey.length >= 3 && innerKey && innerKey.includes(targetKey));
      });
      const anyMatched = matchFlags.some(Boolean);
      const matchedFile = anyMatched ? cg.files[matchFlags.indexOf(true)] : null;
      const matchedSafePath = matchedFile ? matchedFile.fullPath : '';
      const matchedEntityLabel = matchedFile
        ? formatTitle(matchedFile.desa || matchedFile.kec || matchedFile.kab || matchedFile.fileName)
        : '';

      const groupItems = cg.files.map((pf, idx) => {
        let status = 'suspect';
        let selected = false;

        if (anyMatched) {
          if (matchFlags[idx]) {
            status = 'matched';
            selected = false;
          } else {
            status = 'swapped';
            selected = true;
            nextSwappedPaths.add(pf.fullPath);
          }
        } else {
          if (idx === 0) {
            status = 'suspect_keep';
            selected = false;
          } else {
            status = 'suspect';
            selected = true;
            nextSwappedPaths.add(pf.fullPath);
          }
        }

        const entry = {
          id: `cdup_${itemCounter++}`,
          groupId: groupCounter,
          pf,
          file: pf.file,
          size: pf.size,
          fileName: pf.fileName,
          fullPath: pf.fullPath,
          rootFolder: pf.rootFolder,
          status,
          matchedEntityLabel,
          matchedSafePath,
          snippet,
          selected,
          parentDirHandle: pf.file.parentDirHandle || null,
          rootDirHandle: pf.file.rootDirHandle || null,
          fileHandleName: pf.file.fileHandleName || pf.fileName
        };
        builtItems.push(entry);
        return entry;
      });

      builtGroups.push({
        groupId: groupCounter,
        hash: cg.hash,
        matchedEntityLabel,
        snippet,
        items: groupItems
      });
    }

    if (myRunId !== contentAuditRunId) return;

    contentDupGroups = builtGroups;
    contentDupItems = builtItems;
    swappedPathSet = nextSwappedPaths;

    const swappedCount = contentDupItems.filter(it => it.status === 'swapped' || it.status === 'suspect').length;

    if (btnContentAuditStatus) {
      if (swappedCount > 0) {
        btnContentAuditStatus.classList.add('has-findings');
        btnContentAuditStatus.textContent = `⚠️ ${swappedCount.toLocaleString('id-ID')} Isi File Sama ↓`;
        btnContentAuditStatus.title = `Ditemukan ${builtGroups.length} grup file beda nama tapi isi sama persis (${swappedCount} file tertukar/perlu unduh ulang) — klik untuk melihat!`;
      } else {
        btnContentAuditStatus.classList.remove('has-findings');
        btnContentAuditStatus.textContent = `✅ Isi ${healthyFiles.length.toLocaleString('id-ID')} File Unik`;
        btnContentAuditStatus.title = `Seluruh ${healthyFiles.length} file sehat sudah diperiksa isinya dan tidak ada file tertukar.`;
      }
    }

    renderContentDuplicatesSection();
    if (swappedCount > 0) {
      renderMatrixTable();
      showToast(`🔬 Perhatian: ditemukan ${builtGroups.length} grup file nama beda tapi isi sama persis (${swappedCount} file tertukar)!`, 'info');
    }
  }

  btnContentAuditStatus?.addEventListener('click', () => {
    if (sectionContentDuplicates && sectionContentDuplicates.style.display !== 'none') {
      sectionContentDuplicates.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (contentDupGroups.length === 0) {
      showToast('Semua file memiliki isi yang unik — tidak ditemukan file nama beda tapi isi sama!', 'success');
    }
  });

  function renderContentDuplicatesSection() {
    if (!sectionContentDuplicates) return;
    if (contentDupGroups.length === 0) {
      sectionContentDuplicates.style.display = 'none';
      return;
    }

    sectionContentDuplicates.style.display = 'block';
    const swappedCount = contentDupItems.filter(it => it.status === 'swapped' || it.status === 'suspect').length;
    if (contentDupTitle) {
      contentDupTitle.textContent = `🔬 Deteksi Nama Beda Tapi Isi Excel Sama (${contentDupGroups.length} Grup)`;
    }
    if (contentDupBadge) {
      contentDupBadge.textContent = `${swappedCount.toLocaleString('id-ID')} File Tertukar`;
    }

    renderContentDuplicatesTable();
  }

  function updateContentDupCounters() {
    const selectedItems = contentDupItems.filter(it => it.selected);
    const selectableItems = contentDupItems.filter(it => it.status !== 'matched');
    const allSelected = selectableItems.length > 0 && selectableItems.every(it => it.selected);

    if (contentDupSelectAll) {
      contentDupSelectAll.checked = allSelected;
      contentDupSelectAll.indeterminate = !allSelected && selectedItems.length > 0;
    }
    if (contentDupSelectedCount) {
      contentDupSelectedCount.textContent = selectedItems.length.toLocaleString('id-ID');
    }
    if (btnContentDupDelete) {
      btnContentDupDelete.disabled = selectedItems.length === 0;
      btnContentDupDelete.textContent = `🗑️ Hapus ${selectedItems.length.toLocaleString('id-ID')} File Tertukar di Disk`;
    }
    if (btnContentDupQueue) {
      btnContentDupQueue.disabled = selectedItems.length === 0;
      btnContentDupQueue.textContent = `⚡ Antrekan Download Ulang (${selectedItems.length.toLocaleString('id-ID')})`;
    }
  }

  function renderContentDuplicatesTable() {
    if (!contentDupTbody) return;

    if (contentDupTableInfo) {
      contentDupTableInfo.textContent = `Menampilkan ${contentDupItems.length.toLocaleString('id-ID')} file dalam ${contentDupGroups.length} grup isi identik`;
    }

    contentDupTbody.innerHTML = contentDupItems.map(it => {
      const pf = it.pf;
      const kabText = formatTitle(pf.kab) || '-';
      const kecText = formatTitle(pf.kec) || '';
      const desaText = formatTitle(pf.desa) || '';
      let wilayahHtml = `<strong>${escapeHtml(kabText)}</strong>`;
      if (pf.fileLevel === 'desa') {
        wilayahHtml = `<strong>${escapeHtml(desaText || '-')}</strong><div style="font-size:11px; color:var(--text-secondary);">Kec. ${escapeHtml(kecText || '-')} • ${escapeHtml(kabText)}</div>`;
      } else if (pf.fileLevel === 'kec') {
        wilayahHtml = `<strong>${escapeHtml(kecText || '-')}</strong><div style="font-size:11px; color:var(--text-secondary);">${escapeHtml(kabText)}</div>`;
      }

      const periodInfo = [formatPeriodeLabel(pf.periode), pf.tahun && pf.tahun !== pf.periode ? pf.tahun : '', pf.tipe].filter(Boolean).join(' • ');

      let analysisHtml = '';
      if (it.status === 'matched') {
        analysisHtml = `<span class="badge-content-ok">✅ Isi Cocok (Benar)</span>`;
      } else if (it.status === 'swapped') {
        analysisHtml = `<span class="badge-content-swapped">🔴 Isi Tertukar (Isi milik ${escapeHtml(it.matchedEntityLabel)})</span>`;
      } else if (it.status === 'suspect_keep') {
        analysisHtml = `<span class="badge-content-suspect">⚠️ Isi Identik (Contoh Utama)</span>`;
      } else {
        analysisHtml = `<span class="badge-content-suspect">⚠️ Isi Identik (Perlu Cek / Unduh)</span>`;
      }
      if (it.snippet) {
        analysisHtml += `<div class="content-snippet" title="${escapeHtml(it.snippet)}">📄 ${escapeHtml(it.snippet)}</div>`;
      }

      return `<tr class="${it.status === 'swapped' ? 'row-incomplete' : ''}">
        <td class="cell-center">
          <input type="checkbox" class="content-dup-check" data-id="${escapeHtml(it.id)}" ${it.selected ? 'checked' : ''} style="width:15px; height:15px; accent-color:#E11D48; cursor:pointer;">
        </td>
        <td class="cell-center"><span class="content-group-pill">Grup #${it.groupId}</span></td>
        <td>
          <div class="zerokb-file-name">${escapeHtml(it.fileName)}</div>
          <div class="zerokb-file-path" title="${escapeHtml(it.fullPath)}">📁 ${escapeHtml(it.fullPath)}</div>
        </td>
        <td class="cell-center"><span style="font-family:'JetBrains Mono', monospace; font-size:11px; font-weight:600; color:var(--text-secondary);">${formatFileSize(it.size)}</span></td>
        <td>${wilayahHtml}</td>
        <td>
          <div style="font-weight:700; color:var(--primary); font-size:12px;">${escapeHtml(pf.tableName || '-')}</div>
          <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(periodInfo || '-')}</div>
        </td>
        <td>${analysisHtml}</td>
      </tr>`;
    }).join('');

    contentDupTbody.querySelectorAll('.content-dup-check').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const id = e.target.getAttribute('data-id');
        const target = contentDupItems.find(it => it.id === id);
        if (target) target.selected = e.target.checked;
        updateContentDupCounters();
      });
    });

    updateContentDupCounters();
  }

  contentDupSelectAll?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    contentDupItems.forEach(it => {
      if (checked) {
        // Saat "Pilih Semua", hanya centang yang tertukar/suspect (jangan centang yang Isi Cocok!)
        it.selected = (it.status !== 'matched' && it.status !== 'suspect_keep');
      } else {
        it.selected = false;
      }
    });
    renderContentDuplicatesTable();
  });

  btnContentDupCopy?.addEventListener('click', () => {
    if (contentDupItems.length === 0) return;
    const lines = contentDupItems.map((it, i) =>
      `${i + 1}. [Grup #${it.groupId} | ${it.status.toUpperCase()}] ${it.fullPath}${it.matchedEntityLabel ? ` (Isi cocok milik: ${it.matchedEntityLabel})` : ''}`
    );
    const text = `Daftar File Nama Beda Tapi Isi Excel Sama (${contentDupGroups.length} grup):\n` + lines.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      showToast('Daftar file isi identik berhasil disalin ke clipboard!', 'success');
    });
  });

  btnContentDupDelete?.addEventListener('click', () => {
    const targets = contentDupItems.filter(it => it.selected);
    if (targets.length === 0) {
      showToast('Centang minimal 1 file tertukar yang ingin dihapus.', 'info');
      return;
    }
    openDeleteModal('content_dup', targets);
  });

  btnContentDupQueue?.addEventListener('click', () => {
    const selected = contentDupItems.filter(it => it.selected);
    if (selected.length === 0) {
      showToast('Centang minimal 1 file tertukar yang ingin diunduh ulang.', 'info');
      return;
    }
    const items = selected.map(it => {
      const pf = it.pf;
      return {
        code: pf.desaCode || pf.kecCode || pf.kabCode || pf.locationCode || '',
        kab: formatTitle(pf.kab || ''),
        kabCode: pf.kabCode || '',
        kec: formatTitle(pf.kec || ''),
        kecCode: pf.kecCode || '',
        desa: formatTitle(pf.desa || ''),
        desaCode: pf.desaCode || '',
        tableName: normalizeTableName(pf.tableName || '') || pf.tableName || 'Tabel1',
        fileLevel: pf.fileLevel || 'kec',
        periode: pf.periode || detectedPeriode || '',
        tahun: pf.tahun || detectedTahun || '',
        tipe: pf.tipe || detectedTipe || 'dallap',
        jenisLaporan: pf.jenisLaporan || '',
        sasaran: pf.sasaran || '',
        isZeroKb: false,
        isContentSwapped: true,
        sourceFileName: it.fileName
      };
    });
    openRetryModal(items, 'content_dup');
  });

  // ── 7. Render Top Missing Grid & Breakdown Insight ───────
  function renderTopMissingGrid(missingEntities, targetEntityName) {
    topMissingTitle.textContent = `🚨 Daftar ${targetEntityName} yang Kurang (Perlu Download Ulang)`;
    topMissingBadge.textContent = `${missingEntities.length} ${targetEntityName}`;
    topMissingGrid.innerHTML = '';

    if (missingEntities.length === 0) {
      if (missingInsightCard) missingInsightCard.style.display = 'none';
      return;
    }

    if (missingInsightCard) missingInsightCard.style.display = 'block';

    // 1. Hitung Distribusi Beban Kekurangan (mengapa jml wilayah != jml file)
    const missDist = {};
    const missingByKab = {};
    const missingByTable = {};

    detectedTables.forEach(t => {
      if (tableSummary[t] && tableSummary[t].missingCount > 0) {
        missingByTable[t] = tableSummary[t].missingCount;
      }
    });

    missingEntities.forEach(ent => {
      const count = ent.missingTables.length;
      missDist[count] = (missDist[count] || 0) + 1;

      const kabName = ent.kab || 'Wilayah Terdeteksi';
      if (!missingByKab[kabName]) {
        missingByKab[kabName] = { kabName, entCount: 0, fileCount: 0 };
      }
      missingByKab[kabName].entCount++;
      missingByKab[kabName].fileCount += count;
    });

    const distSortedKeys = Object.keys(missDist).sort((a, b) => Number(a) - Number(b));
    const distParts = distSortedKeys.map(count => {
      return `<strong>${missDist[count]}</strong> ${targetEntityName.toLowerCase()} kurang <strong>${count} file</strong>`;
    });

    if (insightDistContent) {
      insightDistContent.innerHTML = `
        <div>Wilayah belum lengkap: <strong>${missingEntities.length} ${targetEntityName}</strong></div>
        <div style="margin-top: 4px; line-height: 1.6;">• ${distParts.join('<br>• ')}</div>
        <div class="insight-dist-highlight">
          <span>💡 Total berkas yang harus diunduh: <strong>${totalMissingFiles} file .xlsx</strong></span>
        </div>
      `;
    }

    // 2. Rincian File Kurang per Tabel
    if (insightTablesContent) {
      const sortedTables = Object.entries(missingByTable).sort((a, b) => b[1] - a[1]);
      if (sortedTables.length > 0) {
        insightTablesContent.innerHTML = sortedTables.map(([tbl, count]) => {
          return `<span class="insight-chip-table"><span>${tbl}:</span> <strong>Kurang ${count} file</strong></span>`;
        }).join('');
      } else {
        insightTablesContent.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">Semua tabel lengkap</span>';
      }
    }

    // 3. Persebaran per Kab/Kota
    if (insightKabsContent) {
      const sortedKabs = Object.values(missingByKab).sort((a, b) => b.fileCount - a.fileCount);
      if (sortedKabs.length > 0) {
        insightKabsContent.innerHTML = sortedKabs.map(k => {
          return `<span class="insight-chip-kab" data-kab="${k.kabName}" title="Klik untuk memfilter kabupaten ${k.kabName}">📍 ${k.kabName}: <strong>${k.entCount} ${targetEntityName.toLowerCase().slice(0, 3)} (${k.fileCount} file)</strong></span>`;
        }).join('');

        // Listener filter klik
        insightKabsContent.querySelectorAll('.insight-chip-kab').forEach(chip => {
          chip.addEventListener('click', () => {
            const targetKab = chip.getAttribute('data-kab');
            if (targetKab && selectFilterKab) {
              selectFilterKab.value = targetKab;
              selectFilterKab.dispatchEvent(new Event('change'));
              document.getElementById('matrix-section-title')?.scrollIntoView({ behavior: 'smooth' });
              showToast(`Memfilter matriks untuk: ${targetKab}`, 'info');
            }
          });
        });
      } else {
        insightKabsContent.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">-</span>';
      }
    }

    // 4. Update KPI Card Subtext dengan rincian ringkas & tooltip informatif
    if (statMissingFilesTotal) {
      statMissingFilesTotal.textContent = `${totalMissingFiles.toLocaleString('id-ID')} file belum terunduh`;
      statMissingFilesTotal.title = `Total ${totalMissingFiles} berkas fisik belum terunduh (${distSortedKeys.map(c => `${missDist[c]} ${targetEntityName.toLowerCase()} kurang ${c} file`).join(', ')})`;
    }

    // 5. Render Tiap Card Wilayah yang Kurang
    const toShow = missingEntities.slice(0, 50);

    toShow.forEach(ent => {
      const card = document.createElement('div');
      card.className = 'missing-card';

      const zeroKbSet = new Set(ent.zeroKbTables || []);
      const chipsHtml = ent.missingTables.map(t =>
        zeroKbSet.has(t)
          ? `<span class="table-chip-missing" style="background:#FEF3C7; color:#B45309; border-color:#FDE68A;" title="File ada di disk tetapi berukuran 0 KB / rusak">🩹 ${t} (0 KB)</span>`
          : `<span class="table-chip-missing">✕ ${t}</span>`
      ).join('');

      let title = ent.desa || ent.kec || ent.kab || ent.key;
      let subtitle = '';
      if (ent.type === 'desa') {
        subtitle = `📍 ${ent.kab} • Kec. ${ent.kec}`;
      } else if (ent.type === 'kec') {
        subtitle = `📍 ${ent.kab}`;
      } else {
        subtitle = `📍 Provinsi Aceh`;
      }

      const totalT = detectedTables.length;
      const missingT = ent.missingTables.length;
      const foundT = totalT - missingT;
      const pctFound = totalT > 0 ? Math.round((foundT / totalT) * 100) : 0;

      card.innerHTML = `
        <div class="missing-card-header">
          <div>
            <span class="missing-card-code">${ent.code || ent.fullCode || '-'}</span>
            <span class="missing-card-title">${title}</span>
          </div>
          <span class="missing-badge-count">Kurang ${missingT} File</span>
        </div>
        <div class="missing-card-kab">${subtitle}</div>
        <div class="missing-card-progress">
          <span>Sudah ada: <strong>${foundT} dari ${totalT} tabel</strong></span>
          <span>Status: <strong>${pctFound}% Lengkap</strong></span>
        </div>
        <div style="font-size: 11px; font-weight: 600; color: #991B1B; margin-top: 2px;">Tabel yang belum ada (${missingT} file):</div>
        <div class="missing-table-chips">
          ${chipsHtml}
        </div>
      `;
      topMissingGrid.appendChild(card);
    });

    if (missingEntities.length > 50) {
      const hint = document.createElement('div');
      hint.style.gridColumn = '1 / -1';
      hint.style.textAlign = 'center';
      hint.style.padding = '8px';
      hint.style.color = 'var(--text-muted)';
      hint.style.fontSize = '12px';
      hint.textContent = `...dan ${missingEntities.length - 50} ${targetEntityName} lainnya. Lihat tabel matriks detail di bawah untuk daftar lengkap.`;
      topMissingGrid.appendChild(hint);
    }
  }

  // ── 8. Render Table Summary Grid ─────────────────────────
  function renderTableSummaryGrid(totalEntities) {
    tableSummaryGrid.innerHTML = '';
    const allowPerTableDelete = detectedTables.length >= 2;

    for (const t of detectedTables) {
      const s = tableSummary[t];
      const isComplete = (s.missingCount === 0);
      const pct = totalEntities > 0 ? ((s.foundCount / totalEntities) * 100).toFixed(0) : 100;
      const normT = normalizeTableName(t);
      const matchingRawFiles = allowPerTableDelete
        ? parsedFiles.filter(pf => (normalizeTableName(pf.fileOwnTableName || pf.tableName || '') || 'Lainnya') === normT)
        : [];

      const card = document.createElement('div');
      card.className = `table-summary-card ${isComplete ? 'complete' : 'incomplete'}`;
      card.innerHTML = `
        <div class="table-card-top">
          <span class="table-card-name">${escapeHtml(t)}</span>
          <span class="table-card-badge ${isComplete ? 'badge-complete' : 'badge-missing'}">
            ${isComplete ? '✅ Lengkap' : `❌ Kurang ${s.missingCount}`}
          </span>
        </div>
        <div class="table-card-count">
          ${s.foundCount} / ${totalEntities} file (${pct}%)
        </div>
        <div class="table-card-bar">
          <div class="table-card-fill ${isComplete ? '' : 'incomplete'}" style="width: ${pct}%;"></div>
        </div>
        ${allowPerTableDelete && matchingRawFiles.length > 0 ? `
          <div class="table-card-actions">
            <button type="button" class="btn-table-card-delete" data-delete-table="${escapeHtml(t)}" title="Hapus semua ${matchingRawFiles.length} file ${escapeHtml(t)} dari disk jika tabel ini adalah penyusup">
              🗑️ Hapus ${matchingRawFiles.length.toLocaleString('id-ID')} File
            </button>
          </div>
        ` : ''}
      `;

      const deleteBtn = card.querySelector('.btn-table-card-delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', () => {
          const targets = matchingRawFiles.map((pf, idx) => ({
            id: `tbl_${normT}_${idx}`,
            pf,
            file: pf.file,
            size: pf.size,
            fileName: pf.fileName,
            fullPath: pf.fullPath,
            rootFolder: pf.rootFolder,
            parentDirHandle: pf.file.parentDirHandle || null,
            rootDirHandle: pf.file.rootDirHandle || null,
            fileHandleName: pf.file.fileHandleName || pf.fileName
          }));
          if (targets.length > 0) {
            openDeleteModal('intruders', targets);
          }
        });
      }

      tableSummaryGrid.appendChild(card);
    }
  }

  // ── 9. Filter & Search Handlers ──────────────────────────
  function populateFilterDropdowns(allEntities) {
    // 1. Kabupaten Filter
    const kabSet = new Set(allEntities.map(e => e.kab).filter(Boolean));
    const sortedKab = Array.from(kabSet).sort((a, b) => a.localeCompare(b));
    selectFilterKab.innerHTML = '<option value="">Semua Kabupaten</option>' +
      sortedKab.map(k => `<option value="${k}">${k}</option>`).join('');

    // 2. Kecamatan Filter (Aktif di mode Desa)
    if (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec') {
      selectFilterKec.style.display = 'inline-block';
      const kecSet = new Set(allEntities.map(e => e.kec).filter(Boolean));
      const sortedKec = Array.from(kecSet).sort((a, b) => a.localeCompare(b));
      selectFilterKec.innerHTML = '<option value="">Semua Kecamatan</option>' +
        sortedKec.map(kc => `<option value="${kc}">${kc}</option>`).join('');
    } else {
      selectFilterKec.style.display = 'none';
      selectFilterKec.innerHTML = '<option value="">Semua Kecamatan</option>';
    }

    // 3. Tables Filter
    selectFilterTable.innerHTML = '<option value="">Semua Tabel</option>' +
      detectedTables.map(t => `<option value="${t}">${t}</option>`).join('');
  }

  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeTabFilter = tab.getAttribute('data-filter');
      renderMatrixTable();
    });
  });

  inputSearch.addEventListener('input', (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    btnClearSearch.style.display = searchQuery ? 'block' : 'none';
    renderMatrixTable();
  });

  btnClearSearch.addEventListener('click', () => {
    inputSearch.value = '';
    searchQuery = '';
    btnClearSearch.style.display = 'none';
    renderMatrixTable();
  });

  selectFilterKab.addEventListener('change', (e) => {
    selectedFilterKab = e.target.value;
    renderMatrixTable();
  });

  selectFilterKec.addEventListener('change', (e) => {
    selectedFilterKec = e.target.value;
    renderMatrixTable();
  });

  selectFilterTable.addEventListener('change', (e) => {
    selectedFilterTable = e.target.value;
    renderMatrixTable();
  });

  // ── 10. Render Matrix Table ──────────────────────────────
  function renderMatrixTable() {
    const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');
    const isKecMode = (activeEffectiveScope === 'kec_kab' || activeEffectiveScope === 'kec_prov');

    // Table Header
    let theadHtml = `<tr>
      <th class="sticky-col-1" style="width: 36px; text-align: center;">#</th>
      <th class="sticky-col-2" style="width: 60px;">Kode</th>
      <th class="sticky-col-3" style="width: 130px;">Kabupaten</th>`;

    if (isDesaMode) {
      theadHtml += `<th style="min-width: 140px;">Kecamatan</th>`;
      theadHtml += `<th style="min-width: 160px;">Nama Desa</th>`;
    } else if (isKecMode) {
      theadHtml += `<th style="min-width: 170px;">Nama Kecamatan</th>`;
    }

    theadHtml += `<th style="text-align: center; width: 100px;">Status</th>`;

    for (const t of detectedTables) {
      if (selectedFilterTable && selectedFilterTable !== t) continue;
      theadHtml += `<th style="text-align: center; min-width: 75px;" title="${t}">${t}</th>`;
    }

    theadHtml += `</tr>`;
    matrixThead.innerHTML = theadHtml;

    // Filter data
    const allEntities = Object.values(entityMap);
    const filtered = allEntities.filter(ent => {
      // Tab filter
      if (activeTabFilter === 'missing' && ent.isComplete) return false;
      if (activeTabFilter === 'complete' && !ent.isComplete) return false;

      // Filter Kabupaten
      if (selectedFilterKab && ent.kab !== selectedFilterKab) return false;

      // Filter Kecamatan
      if (selectedFilterKec && ent.kec !== selectedFilterKec) return false;

      // Filter Spesifik Tabel
      if (selectedFilterTable && !ent.missingTables.includes(selectedFilterTable) && activeTabFilter === 'missing') return false;

      // Search query
      if (searchQuery) {
        const text = `${ent.code} ${ent.fullCode} ${ent.kab} ${ent.kec} ${ent.desa} ${ent.key}`.toLowerCase();
        if (!text.includes(searchQuery)) return false;
      }

      return true;
    });

    tableInfo.textContent = `Menampilkan ${filtered.length} dari ${allEntities.length} data`;

    // Table Body
    let tbodyHtml = '';
    filtered.forEach((ent, idx) => {
      const isMissing = !ent.isComplete;
      tbodyHtml += `<tr class="${isMissing ? 'row-incomplete' : ''}">
        <td class="sticky-col-1 cell-center" style="color: var(--text-muted); font-size: 11px;">${idx + 1}</td>
        <td class="sticky-col-2 cell-code">${ent.code || ent.fullCode || '-'}</td>
        <td class="sticky-col-3 cell-kab" title="${ent.kab}">${ent.kab || '-'}</td>`;

      if (isDesaMode) {
        tbodyHtml += `<td class="cell-kec" title="${ent.kec}">${ent.kec || '-'}</td>`;
        tbodyHtml += `<td class="cell-desa" title="${ent.desa}"><strong>${ent.desa || ent.key}</strong></td>`;
      } else if (isKecMode) {
        tbodyHtml += `<td class="cell-kec" title="${ent.kec}"><strong>${ent.kec || ent.key}</strong></td>`;
      }

      tbodyHtml += `<td class="cell-center">
        ${isMissing
          ? `<span class="missing-badge-count" style="font-size: 10px; padding: 2px 6px;">Kurang ${ent.missingTables.length}</span>`
          : `<span style="color: var(--success); font-weight: 700; font-size: 11px;">✅ Lengkap</span>`}
      </td>`;

      for (const t of detectedTables) {
        if (selectedFilterTable && selectedFilterTable !== t) continue;
        const fileObj = ent.tables[t];
        if (fileObj && fileObj.isZeroKb) {
          tbodyHtml += `<td class="cell-center">
            <span class="status-zerokb" title="File 0 KB / Rusak: ${escapeHtml(fileObj.name)} (${formatFileSize(fileObj.size)}) — ${escapeHtml(fileObj.path)}">⚠️ 0 KB</span>
          </td>`;
        } else if (fileObj && swappedPathSet.has(fileObj.path)) {
          tbodyHtml += `<td class="cell-center">
            <span class="status-content-dup" title="Nama beda tapi isi file identik dengan wilayah lain! Cek panel 'Deteksi Nama Beda Tapi Isi Excel Sama'.">⚠️ Isi Sama</span>
          </td>`;
        } else if (fileObj && fileObj.fileCount > 1) {
          tbodyHtml += `<td class="cell-center">
            <span class="status-dup" title="Dobel download (${fileObj.fileCount} file untuk wilayah &amp; tabel ini): ${(fileObj.duplicatePaths || [fileObj.path]).map(p => escapeHtml(p)).join(' | ')}">✅ ×${fileObj.fileCount}</span>
          </td>`;
        } else if (fileObj) {
          tbodyHtml += `<td class="cell-center">
            <span class="status-ok" title="Ada: ${escapeHtml(fileObj.name)} (${formatFileSize(fileObj.size)}) — ${escapeHtml(fileObj.path)}">✅</span>
          </td>`;
        } else {
          tbodyHtml += `<td class="cell-center">
            <span class="status-miss" title="Kurang: File ${escapeHtml(t)} belum ada untuk wilayah ini">❌</span>
          </td>`;
        }
      }

      tbodyHtml += `</tr>`;
    });

    if (filtered.length === 0) {
      const colSpan = (isDesaMode ? 6 : isKecMode ? 5 : 4) + (selectedFilterTable ? 1 : detectedTables.length);
      tbodyHtml = `<tr><td colspan="${colSpan}" style="text-align: center; padding: 36px; color: var(--text-muted);">
        Tidak ada data yang cocok dengan filter / pencarian ini.
      </td></tr>`;
    }

    matrixTbody.innerHTML = tbodyHtml;
  }

  // ── 11. Actions: Salin Laporan, Export CSV, Queue Retry ──
  btnCopySummary.addEventListener('click', () => {
    if (activeEffectiveScope === 'zero_kb') {
      const needCount = zeroKbFiles.filter(z => !z.hasValidCopy).length;
      let report = `🩹 LAPORAN AUDIT UKURAN FILE (0 KB) SIGA\n`;
      report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
      report += `📁 Folder Dipindai    : ${folderName} (${scannedFolders.length} folder)\n`;
      report += `📄 Total File Dipindai: ${parsedFiles.length.toLocaleString('id-ID')} file\n`;
      report += `✅ File Sehat         : ${(parsedFiles.length - zeroKbFiles.length).toLocaleString('id-ID')} file\n`;
      report += `🩹 File Bermasalah    : ${zeroKbFiles.length.toLocaleString('id-ID')} file (≤ ${formatFileSize(zeroKbThreshold)})\n`;
      report += `🔴 Perlu Download     : ${needCount.toLocaleString('id-ID')} file\n`;
      report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
      if (zeroKbFiles.length > 0) {
        report += `🚨 DAFTAR FILE 0 KB / KOSONG:\n`;
        zeroKbFiles.forEach((z, i) => {
          report += `${i + 1}. [${formatFileSize(z.size)}] ${z.fullPath}\n`;
        });
      }
      report += `\nDiperiksa otomatis menggunakan SIGA Smart Downloader.`;
      navigator.clipboard.writeText(report).then(() => {
        showToast('Laporan audit file 0 KB berhasil disalin ke clipboard!', 'success');
      }).catch(err => {
        showToast('Gagal menyalin: ' + err.message, 'danger');
      });
      return;
    }

    const allEntities = Object.values(entityMap);
    const missingEntities = allEntities.filter(e => !e.isComplete);
    const totalEntities = allEntities.length;
    const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');

    let report = `📊 LAPORAN AUDIT HASIL UNDUHAN TABEL SIGA\n`;
    report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    report += `📁 Folder             : ${folderName}\n`;
    report += `🎯 Mode Audit         : ${dashboardScopeBadge.textContent}\n`;
    report += `📄 Total File Fisik   : ${parsedFiles.length.toLocaleString('id-ID')} file\n`;
    if (duplicateExcessFiles.length > 0) {
      report += `♊ File Duplikat      : ${duplicateExcessFiles.length.toLocaleString('id-ID')} salinan berlebih (${duplicateGroups.length} grup)\n`;
    }
    report += `🩹 File 0 KB / Kosong : ${zeroKbFiles.length.toLocaleString('id-ID')} file\n`;
    report += `📊 Total Tabel        : ${detectedTables.length} (${detectedTables.join(', ')})\n`;
    report += `🗺️ Total Target       : ${totalEntities}\n`;
    report += `✅ Lengkap            : ${totalEntities - missingEntities.length}\n`;
    report += `❌ Belum Lengkap      : ${missingEntities.length} (${totalMissingFiles} file belum unduh/0 KB)\n`;
    report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

    if (missingEntities.length > 0) {
      report += `🚨 DAFTAR YANG BELUM LENGKAP:\n`;
      missingEntities.forEach((ent, i) => {
        if (isDesaMode) {
          report += `${i + 1}. [${ent.code}] ${ent.kab} — Kec. ${ent.kec} — Desa ${ent.desa}\n`;
        } else {
          report += `${i + 1}. [${ent.code}] ${ent.kab} — ${ent.kec || ent.kab}\n`;
        }
        const zSet = new Set(ent.zeroKbTables || []);
        const formattedTables = ent.missingTables.map(t => zSet.has(t) ? `${t} (0 KB)` : t);
        report += `   Kurang di ${ent.missingTables.length} Tabel: ${formattedTables.join(', ')}\n`;
      });
      report += `\n`;
    }

    report += `📋 RINGKASAN JUMLAH FILE PER TABEL:\n`;
    for (const t of detectedTables) {
      const s = tableSummary[t];
      report += `• ${t.padEnd(10)}: ${s.foundCount}/${totalEntities} file ${s.missingCount > 0 ? `(Kurang ${s.missingCount}${s.zeroKbCount > 0 ? `, ${s.zeroKbCount} file 0 KB` : ''})` : '✅ Lengkap'}\n`;
    }

    report += `\nDiperiksa otomatis menggunakan SIGA Smart Downloader.`;

    navigator.clipboard.writeText(report).then(() => {
      showToast('Laporan audit berhasil disalin ke clipboard!', 'success');
    }).catch(err => {
      showToast('Gagal menyalin: ' + err.message, 'danger');
    });
  });

  btnCopyMissingOnly.addEventListener('click', () => {
    if (activeEffectiveScope === 'zero_kb') {
      btnZeroKbCopy?.click();
      return;
    }

    const missingEntities = Object.values(entityMap).filter(e => !e.isComplete);
    if (missingEntities.length === 0) {
      showToast('Semua data sudah lengkap 100%!', 'info');
      return;
    }

    const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');
    const lines = missingEntities.map((ent, i) => {
      const zSet = new Set(ent.zeroKbTables || []);
      const tblList = ent.missingTables.map(t => zSet.has(t) ? `${t}[0KB]` : t).join(', ');
      if (isDesaMode) {
        return `${i + 1}. [${ent.code}] ${ent.kab} - Kec. ${ent.kec} - Desa ${ent.desa} (Kurang: ${tblList})`;
      } else {
        return `${i + 1}. [${ent.code}] ${ent.kab} - ${ent.kec || ent.kab} (Kurang: ${tblList})`;
      }
    });

    const text = `Daftar ${missingEntities.length} Data Kurang Unduh:\n` + lines.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      showToast(`${missingEntities.length} data kurang berhasil disalin!`, 'success');
    });
  });

  btnExportCsv.addEventListener('click', () => {
    if (activeEffectiveScope === 'zero_kb') {
      btnZeroKbExportCsv?.click();
      return;
    }

    const allEntities = Object.values(entityMap);
    const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');

    let headers = [];
    if (isDesaMode) {
      headers = ['No', 'Kode_Desa', 'Kabupaten', 'Kecamatan', 'Nama_Desa', 'Status', 'Jumlah_Kurang', 'Tabel_Kurang', ...detectedTables];
    } else {
      headers = ['No', 'Kode_Wilayah', 'Kabupaten', 'Kecamatan', 'Status', 'Jumlah_Kurang', 'Tabel_Kurang', ...detectedTables];
    }

    const rows = [headers];

    allEntities.forEach((ent, i) => {
      let row = [];
      if (isDesaMode) {
        row = [
          i + 1,
          ent.code || ent.fullCode || '',
          `"${(ent.kab || '').replace(/"/g, '""')}"`,
          `"${(ent.kec || '').replace(/"/g, '""')}"`,
          `"${(ent.desa || '').replace(/"/g, '""')}"`,
          ent.isComplete ? 'LENGKAP' : 'KURANG',
          ent.missingTables.length,
          `"${ent.missingTables.join('; ')}"`
        ];
      } else {
        row = [
          i + 1,
          ent.code || ent.fullCode || '',
          `"${(ent.kab || '').replace(/"/g, '""')}"`,
          `"${(ent.kec || '').replace(/"/g, '""')}"`,
          ent.isComplete ? 'LENGKAP' : 'KURANG',
          ent.missingTables.length,
          `"${ent.missingTables.join('; ')}"`
        ];
      }

      for (const t of detectedTables) {
        const fileObj = ent.tables[t];
        if (fileObj && fileObj.isZeroKb) row.push('0_KB_RUSAK');
        else if (fileObj) row.push('ADA');
        else row.push('TIDAK_ADA');
      }

      rows.push(row);
    });

    const csvContent = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Audit_SIGA_${folderName || 'Hasil'}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('File CSV berhasil diunduh.', 'success');
  });

  // ── 12. Unified Retry Queue Builder & Modal Handlers ─────
  function buildRetryItemsFromMissing() {
    const items = [];
    const isDesaScope = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');
    const isKabScope = (activeEffectiveScope === 'kab_prov');

    for (const ent of Object.values(entityMap)) {
      if (ent.isComplete) continue;
      for (const t of ent.missingTables) {
        const fileObj = ent.tables[t];
        const isZeroKb = Boolean(fileObj && fileObj.isZeroKb);
        items.push({
          code: ent.code || ent.fullCode || '',
          kab: ent.kab || '',
          kabCode: ent.kabCode || '',
          kec: ent.kec || '',
          kecCode: ent.kecCode || '',
          desa: ent.desa || '',
          desaCode: ent.desaCode || '',
          tableName: t,
          fileLevel: isDesaScope ? 'desa' : (isKabScope ? 'kab' : 'kec'),
          periode: fileObj?.periode || detectedPeriode || '',
          tahun: fileObj?.tahun || detectedTahun || '',
          tipe: fileObj?.tipe || detectedTipe || 'dallap',
          jenisLaporan: fileObj?.jenisLaporan || detectedJenisLaporan || '',
          sasaran: fileObj?.sasaran || detectedSasaran || '',
          isZeroKb,
          sourceFileName: fileObj?.name || ''
        });
      }
    }
    return items;
  }

  function buildRetryItemsFromZeroKb(listOverride = null) {
    const selectedList = Array.isArray(listOverride) ? listOverride : zeroKbFiles.filter(z => z.selected);
    const dedupMap = new Map();

    for (const z of selectedList) {
      const pf = z.pf;
      const item = {
        code: pf.desaCode || pf.kecCode || pf.kabCode || pf.locationCode || '',
        kab: formatTitle(pf.kab || ''),
        kabCode: pf.kabCode || '',
        kec: formatTitle(pf.kec || ''),
        kecCode: pf.kecCode || '',
        desa: formatTitle(pf.desa || ''),
        desaCode: pf.desaCode || '',
        tableName: normalizeTableName(pf.tableName || '') || pf.tableName || 'Tabel1',
        fileLevel: pf.fileLevel || 'kec',
        periode: pf.periode || detectedPeriode || '',
        tahun: pf.tahun || detectedTahun || '',
        tipe: pf.tipe || detectedTipe || 'dallap',
        jenisLaporan: pf.jenisLaporan || '',
        sasaran: pf.sasaran || '',
        isZeroKb: true,
        sourceFileName: z.fileName,
        sourceFullPath: z.fullPath
      };

      // Deduplikasi agar tidak dobel antrean jika ada 2 file 0 KB untuk entitas + tabel + periode + tahun yang sama
      const dedupKey = `${item.fileLevel}|${item.kabCode || cleanKey(item.kab)}|${item.kecCode || cleanKey(item.kec)}|${item.desaCode || cleanKey(item.desa)}|${item.tableName}|${item.periode}|${item.tahun}|${item.tipe}`;
      if (!dedupMap.has(dedupKey)) {
        dedupMap.set(dedupKey, item);
      }
    }

    return Array.from(dedupMap.values());
  }

  function buildRetryItemsFromCoverageRows(rows) {
    const dedupMap = new Map();

    for (const r of rows) {
      if (!r || r.totalNeeded === 0) continue;

      const pushEntity = (ent, isZeroKb) => {
        const item = {
          code: ent.code || '',
          kab: ent.kab || r.kabName,
          kabCode: ent.kabCode || r.kabCode,
          kec: ent.kec || '',
          kecCode: ent.kecCode || '',
          desa: ent.desa || '',
          desaCode: ent.desaCode || '',
          tableName: r.tableName,
          fileLevel: r.level,
          periode: ent.sampleFile?.periode || r.periode || detectedPeriode || '',
          tahun: ent.sampleFile?.tahun || r.tahun || detectedTahun || '',
          tipe: ent.sampleFile?.tipe || r.tipe || detectedTipe || 'dallap',
          jenisLaporan: ent.sampleFile?.jenisLaporan || r.jenisLaporan || '',
          sasaran: ent.sampleFile?.sasaran || r.sasaran || '',
          isZeroKb
        };
        const dedupKey = `${item.fileLevel}|${item.kabCode}|${item.kecCode}|${item.desaCode}|${item.tableName}|${item.periode}|${item.tahun}|${item.tipe}`;
        if (!dedupMap.has(dedupKey)) {
          dedupMap.set(dedupKey, item);
        }
      };

      r.zeroKbEntities.forEach(ze => pushEntity(ze, true));
      r.absentEntities.forEach(ae => pushEntity(ae, false));
    }

    return Array.from(dedupMap.values());
  }

  function openRetryModal(items, source = 'missing') {
    pendingRetryItems = items;
    pendingRetrySource = source;

    const entityNames = new Set();
    const tableSet = new Set();
    const kabSet = new Set();
    let zeroKbCountInBatch = 0;

    items.forEach(it => {
      entityNames.add(it.desa || it.kec || it.kab || it.sourceFileName || 'Wilayah');
      if (it.tableName) tableSet.add(it.tableName);
      if (it.kab) kabSet.add(it.kab);
      if (it.isZeroKb) zeroKbCountInBatch++;
    });

    if (modalRetryTitle) {
      if (source === 'zerokb') {
        modalRetryTitle.textContent = 'Masukkan File 0 KB ke Antrean Download Ulang';
      } else if (source === 'coverage') {
        modalRetryTitle.textContent = 'Lengkapi Semua Wilayah (File 0 KB + Belum Ada)';
      } else if (source === 'content_dup') {
        modalRetryTitle.textContent = 'Download Ulang File Tertukar / Isi Identik';
      } else {
        modalRetryTitle.textContent = 'Masukkan File Kurang / 0 KB ke Antrean Download';
      }
    }
    if (modalRetryDesc) {
      const absentCountInBatch = items.length - zeroKbCountInBatch;
      if (source === 'zerokb') {
        modalRetryDesc.innerHTML = `Sistem akan memasukkan <strong id="modal-total-missing-files" class="text-danger">${items.length}</strong> file <strong>0 KB / kosong (unik, tanpa duplikat)</strong> dari <strong id="modal-total-missing-kecs">${entityNames.size}</strong> wilayah/desa langsung ke antrean ekstensi dengan status <span class="badge-status-fail">🔴 GAGAL (Error)</span>.`;
      } else if (source === 'coverage') {
        modalRetryDesc.innerHTML = `Sistem akan memasukkan <strong id="modal-total-missing-files" class="text-danger">${items.length}</strong> file (<strong>${zeroKbCountInBatch} ganti file 0 KB</strong> + <strong>${absentCountInBatch} wilayah belum ada file</strong>) dari <strong id="modal-total-missing-kecs">${entityNames.size}</strong> wilayah/desa ke antrean ekstensi dengan status <span class="badge-status-fail">🔴 GAGAL (Error)</span>.`;
      } else if (source === 'content_dup') {
        modalRetryDesc.innerHTML = `Sistem akan memasukkan <strong id="modal-total-missing-files" class="text-danger">${items.length}</strong> file yang <strong>isi-nya tertukar / identik</strong> dari <strong id="modal-total-missing-kecs">${entityNames.size}</strong> wilayah/desa ke antrean ekstensi dengan status <span class="badge-status-fail">🔴 GAGAL (Error)</span> untuk diunduh ulang dan ditimpa.`;
      } else {
        modalRetryDesc.innerHTML = `Sistem akan memasukkan <strong id="modal-total-missing-files" class="text-danger">${items.length}</strong> file (${zeroKbCountInBatch > 0 ? `termasuk <strong>${zeroKbCountInBatch} file 0 KB</strong>` : 'belum ada di disk'}) dari <strong id="modal-total-missing-kecs">${entityNames.size}</strong> entitas wilayah/desa langsung ke antrean ekstensi dengan status <span class="badge-status-fail">🔴 GAGAL (Error)</span>.`;
      }
    } else {
      if (modalTotalMissingFiles) modalTotalMissingFiles.textContent = items.length;
      if (modalTotalMissingKecs) modalTotalMissingKecs.textContent = entityNames.size;
    }

    const kabDisplay = Array.from(kabSet).slice(0, 6).join(', ') + (kabSet.size > 6 ? `, +${kabSet.size - 6} kab lainnya` : '');
    if (modalMissingKecsText) {
      modalMissingKecsText.textContent = `${kabDisplay || 'Wilayah Terdeteksi'} (${entityNames.size} wilayah/desa)`;
    }
    if (modalMissingTablesText) {
      modalMissingTablesText.textContent = Array.from(tableSet).sort(naturalSortTables).join(', ') || '-';
    }

    if (checkOverwriteExisting) {
      checkOverwriteExisting.checked = (source === 'zerokb' || source === 'content_dup' || zeroKbCountInBatch > 0);
    }

    // Pre-select struktur folder di modal sesuai pilihan konfigurasi atau riwayat ekstensi
    if (modalSelectFolderMode) {
      if (folderMode !== 'auto') {
        modalSelectFolderMode.value = folderMode;
      } else if (window.chrome && chrome.storage && chrome.storage.local) {
        const samplePeriode = items[0]?.periode || detectedPeriode;
        const isTahunan = Boolean(samplePeriode && /^\d{4}$/.test(samplePeriode));
        chrome.storage.local.get(['folder_mode_tahunan', 'folder_mode_bulanan', 'userPrefs'], (res) => {
          const pref = isTahunan
            ? (res?.folder_mode_tahunan || res?.userPrefs?.folder_mode_tahunan)
            : (res?.folder_mode_bulanan || res?.userPrefs?.folder_mode_bulanan);
          if (pref) modalSelectFolderMode.value = pref;
        });
      }
    }

    if (modalQueueRetry) modalQueueRetry.style.display = 'flex';
  }

  // Modal Queue Retry Handlers
  btnQueueRetry.addEventListener('click', () => {
    if (activeEffectiveScope === 'zero_kb') {
      // Jika ada wilayah belum lengkap dari analisis Target Wajib (0 KB + Belum Ada), antrekan semuanya agar 100% lengkap!
      const coverageItems = buildRetryItemsFromCoverageRows(kabCoverageRows);
      if (coverageItems.length > 0) {
        openRetryModal(coverageItems, 'coverage');
        return;
      }

      // Fallback jika hanya ada file 0 KB tanpa match kabupaten master
      let retryItems = buildRetryItemsFromZeroKb();
      if (retryItems.length === 0 && zeroKbFiles.length > 0) {
        zeroKbFiles.forEach(z => { z.selected = !z.hasValidCopy; });
        if (!zeroKbFiles.some(z => z.selected)) {
          zeroKbFiles.forEach(z => { z.selected = true; });
        }
        renderZeroKbTable();
        retryItems = buildRetryItemsFromZeroKb();
      }
      if (retryItems.length === 0) {
        showToast('Tidak ada file 0 KB / kurang yang perlu diunduh ulang!', 'success');
        return;
      }
      openRetryModal(retryItems, 'zerokb');
      return;
    }

    const retryItems = buildRetryItemsFromMissing();
    if (retryItems.length === 0) {
      showToast('Semua file unduhan sudah lengkap 100%! Tidak ada yang perlu di-retry.', 'success');
      return;
    }
    openRetryModal(retryItems, 'missing');
  });

  btnCloseModal?.addEventListener('click', () => {
    if (modalQueueRetry) modalQueueRetry.style.display = 'none';
  });

  btnCancelModal?.addEventListener('click', () => {
    if (modalQueueRetry) modalQueueRetry.style.display = 'none';
  });

  btnConfirmQueueFail?.addEventListener('click', async () => {
    const itemsToQueue = pendingRetryItems && pendingRetryItems.length > 0
      ? pendingRetryItems
      : (activeEffectiveScope === 'zero_kb' ? buildRetryItemsFromZeroKb() : buildRetryItemsFromMissing());

    if (itemsToQueue.length === 0) return;

    btnConfirmQueueFail.disabled = true;
    btnConfirmQueueFail.textContent = '⏳ Memproses antrean...';

    try {
      if (!window.chrome || !chrome.storage || !chrome.storage.local) {
        throw new Error('Akses storage Chrome tidak tersedia.');
      }

      // Bersihkan antrean lama jika dipilih
      const shouldClean = checkCleanOldQueue ? checkCleanOldQueue.checked : true;
      if (shouldClean) {
        const allData = await new Promise(r => chrome.storage.local.get(null, r));
        const keysToRemove = Object.keys(allData).filter(k => k.startsWith('tabdownload_') || k.startsWith('auto_'));
        if (keysToRemove.length > 0) {
          await new Promise(r => chrome.storage.local.remove(keysToRemove, r));
        }
      }

      const toSet = {};
      const chosenFolderMode = modalSelectFolderMode?.value || (folderMode === 'auto' ? 'kab' : folderMode);
      const conflictAction = (checkOverwriteExisting && checkOverwriteExisting.checked) ? 'overwrite' : 'uniquify';

      itemsToQueue.forEach((item, idx) => {
        const tableName = item.tableName;
        let tipe = item.tipe || detectedTipe || 'dallap';
        if (tipe === 'yan' || tipe === 'yan-kb' || tipe === 'yan_kb') tipe = 'yankb';

        const nonTabelMeta = getNonTabelMeta(tipe) || getNonTabelMeta(tableName);
        if (nonTabelMeta) {
          tipe = nonTabelMeta.key;
        }
        const isMonitoringKrs = (tipe === 'monitoring-krs');

        const periodeRaw = item.periode || detectedPeriode || '';
        const isTahunan = isMonitoringKrs ? false : Boolean(periodeRaw && /^\d{4}$/.test(periodeRaw));
        const periodeVal = (() => {
          if (isMonitoringKrs) {
            const mSem = String(periodeRaw || '').match(/([12])/);
            return mSem ? mSem[1] : '1';
          }
          return periodeRaw || (isTahunan ? '2026' : 'Februari');
        })();
        const tahunVal = item.tahun || detectedTahun || (isTahunan ? periodeVal : '2026');
        const isDesaItem = (item.fileLevel === 'desa');
        const isKabItem = (item.fileLevel === 'kab');

        const targetUrl = findTableUrl(tableName, tipe, isTahunan);
        const urlHash = safeUrlHash(targetUrl);
        const progressKey = `tabdownload_${urlHash}_${idx}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;

        const kabUpper = (item.kab || '').toUpperCase();
        const kecFormatted = isKabItem
          ? ''
          : (item.kecCode ? `${item.kecCode.slice(-2)} - ${(item.kec || '').toUpperCase()}` : (item.kec || '').toUpperCase());
        const desaFormatted = isDesaItem
          ? (item.desaCode ? `${item.desaCode} - ${(item.desa || '').toUpperCase()}` : (item.desa || '').toUpperCase())
          : '';
        const jenisLaporanVal = item.jenisLaporan || detectedJenisLaporan || ((tipe === 'pelayanan' || tipe === 'yankb') ? 'rekap' : '');
        const menuVal = nonTabelMeta ? nonTabelMeta.menu : 'laporan';
        const submenuVal = nonTabelMeta ? nonTabelMeta.key : (tipe === 'yankb' ? 'yan-kb' : tipe);
        const tabelNameVal = nonTabelMeta ? nonTabelMeta.urlId : tableName;

        const renameContext = {
          menu: menuVal,
          submenu: submenuVal,
          periode: periodeVal,
          tahun: tahunVal,
          kab: kabUpper,
          kabCode: item.kabCode || '',
          kec: kecFormatted,
          kecCode: isKabItem ? '' : (item.kecCode || ''),
          desa: desaFormatted,
          desaCode: isDesaItem ? (item.desaCode || '') : '',
          jenisLaporan: jenisLaporanVal,
          sasaran: item.sasaran || detectedSasaran || '',
          tabelName: tabelNameVal,
          folderMode: chosenFolderMode,
          kotaAsli: kabUpper,
          isBatchKabupaten: true,
          conflictAction: conflictAction
        };

        const downloadItem = {
          url: targetUrl,
          kota: `${item.kabCode ? item.kabCode + ' - ' : ''}${kabUpper}`,
          kecamatan: kecFormatted,
          desa: desaFormatted,
          faskes: desaFormatted,
          kabCode: item.kabCode || '',
          kecCode: isKabItem ? '' : (item.kecCode || ''),
          desaCode: isDesaItem ? (item.desaCode || '') : '',
          sasaran: item.sasaran || detectedSasaran || '',
          renameContext: renameContext
        };

        const dataSingle = {
          downloadQueue: [downloadItem],
          periode: periodeVal,
          tahun: tahunVal,
          selectedCities: kabUpper,
          kecamatan: kecFormatted,
          desa: desaFormatted,
          faskes: desaFormatted,
          jenisLaporan: jenisLaporanVal,
          rw: '',
          sasaran: item.sasaran || detectedSasaran || '',
          menu: menuVal,
          submenu: submenuVal,
          progressKey: progressKey,
          openDelay: 5,
          folderMode: chosenFolderMode,
          tabelName: tabelNameVal,
          kotaAsli: kabUpper,
          isBatchKabupaten: true,
          conflictAction: conflictAction
        };

        const prefixReason = item.isZeroKb
          ? 'File 0 KB'
          : (item.isContentSwapped ? 'Isi Tertukar' : 'Kurang di disk');
        const fileLabel = isDesaItem
          ? `${prefixReason}: ${tableName} (${kabUpper} — ${item.kec} — ${item.desa})`
          : isKabItem
            ? `${prefixReason}: ${tableName} (${kabUpper})`
            : `${prefixReason}: ${tableName} (${kabUpper} — ${item.kec || item.kab})`;

        toSet[progressKey] = {
          url: targetUrl,
          status: 'fail', // Muncul di tombol 'Retry Semua Gagal'
          totalFiles: 1,
          filesCompleted: 0,
          fileAkhir: fileLabel,
          urlIndex: idx,
          kota: kabUpper,
          kecamatan: kecFormatted,
          desa: desaFormatted,
          faskes: desaFormatted,
          dataSingle: dataSingle
        };
      });

      toSet['openDownloadTabOnLoad'] = true;
      toSet['auditRetryQueue'] = itemsToQueue.map(m => ({
        code: m.code,
        kab: m.kab,
        kec: m.kec,
        desa: m.desa || '',
        table: m.tableName,
        isZeroKb: Boolean(m.isZeroKb)
      }));

      await new Promise((resolve, reject) => {
        chrome.storage.local.set(toSet, () => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve();
        });
      });

      if (modalQueueRetry) modalQueueRetry.style.display = 'none';
      const labelType = pendingRetrySource === 'zerokb'
        ? 'file 0 KB'
        : (pendingRetrySource === 'content_dup' ? 'file isi tertukar' : 'file kurang/0 KB');
      showToast(`🎉 Sukses! ${itemsToQueue.length} ${labelType} dimasukkan ke antrean sebagai GAGAL. Buka popup ekstensi lalu klik 'Retry Semua Gagal'!`, 'success');

      if (pendingRetrySource === 'zerokb' && btnZeroKbQueueRetry) {
        btnZeroKbQueueRetry.textContent = `✅ ${itemsToQueue.length} File 0 KB di Antrean Ekstensi`;
      }
      if (pendingRetrySource === 'content_dup' && btnContentDupQueue) {
        btnContentDupQueue.textContent = `✅ ${itemsToQueue.length} File Tertukar di Antrean Ekstensi`;
        btnContentDupQueue.style.background = '#059669';
      }
      if (pendingRetrySource === 'coverage' && btnCoverageQueueAll) {
        btnCoverageQueueAll.textContent = `✅ ${itemsToQueue.length} File Lengkap di Antrean Ekstensi`;
        btnCoverageQueueAll.style.background = '#059669';
      }
      if (btnQueueRetry) {
        btnQueueRetry.innerHTML = `✅ ${itemsToQueue.length} File di Antrean Ekstensi`;
        btnQueueRetry.style.background = '#059669';
      }
    } catch (err) {
      console.error('Error menyimpan ke antrean:', err);
      showToast('Gagal menyimpan ke antrean: ' + err.message, 'danger');
    } finally {
      btnConfirmQueueFail.disabled = false;
      btnConfirmQueueFail.textContent = '📥 Masukkan ke Antrean Ekstensi (Status Gagal)';
    }
  });

})();
