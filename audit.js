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
  let rawSpreadsheetFiles = [];          // Raw files terpilih dari folder input
  let parsedFiles = [];                  // File yang berhasil di-parse
  let detectedTables = [];               // Tabel yang dievaluasi (sorted natural)
  let entityMap = {};                    // Map entitas -> status ketersediaan file tabel
  let tableSummary = {};                 // Ringkasan ketersediaan per tabel
  let totalMissingFiles = 0;
  let folderName = '';
  let detectedPeriode = '';
  let detectedTahun = '';
  let detectedTipe = 'dallap';

  // ── Configuration State ─────────────────────────────────
  // 'auto' | 'desa_kab' | 'desa_kec' | 'kec_kab' | 'kec_prov' | 'kab_prov'
  let auditScope = 'auto';
  let configKab = '';                    // Kode Kab (misal '01')
  let configKec = '';                    // Kode Kec (misal '0101')
  let folderMode = 'auto';               // 'auto' | 'kab' | 'tabel' | 'tabel_kab' | 'none'
  let expectedTablesMode = 'auto';       // 'auto' | 'tahunan' | 'bulanan' | 'custom'
  let customTables = '';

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

  // ── DOM Elements: Header & Controls ─────────────────────
  const btnReselectFolder = document.getElementById('btn-reselect-folder');
  const btnReconfig = document.getElementById('btn-reconfig');
  const btnCopySummary = document.getElementById('btn-copy-summary');
  const btnExportCsv = document.getElementById('btn-export-csv');
  const btnCopyMissingOnly = document.getElementById('btn-copy-missing-only');
  const btnQueueRetry = document.getElementById('btn-queue-retry');

  // Config Form
  const configKabSelect = document.getElementById('config-kab');
  const configKecSelect = document.getElementById('config-kec');
  const configKecCol = document.getElementById('config-kec-col');
  const configRowDropdowns = document.getElementById('config-row-dropdowns');
  const customTablesWrap = document.getElementById('custom-tables-wrap');
  const inputCustomTables = document.getElementById('input-custom-tables');

  // Scope Live Switcher (Dashboard)
  const dashboardScopeBadge = document.getElementById('dashboard-scope-badge');
  const dashboardScopeSubinfo = document.getElementById('dashboard-scope-subinfo');
  const quickScopeSelect = document.getElementById('quick-scope-select');
  const quickKabSelect = document.getElementById('quick-kab-select');
  const quickKecSelect = document.getElementById('quick-kec-select');
  const btnApplyQuickScope = document.getElementById('btn-apply-quick-scope');

  // File Picker & Dropzone
  const dropzone = document.getElementById('dropzone');
  const folderInput = document.getElementById('folder-input');
  const btnChooseFolder = document.getElementById('btn-choose-folder');

  // Sections
  const dropzoneSection = document.getElementById('dropzone-section');
  const loadingSection = document.getElementById('loading-section');
  const dashboardSection = document.getElementById('dashboard-section');

  const loadingTitle = document.getElementById('loading-title');
  const loadingDetail = document.getElementById('loading-detail');
  const loadingFill = document.getElementById('loading-progress-fill');

  // KPI Stats
  const statTotalFiles = document.getElementById('stat-total-files');
  const statFolderName = document.getElementById('stat-folder-name');
  const statTotalTables = document.getElementById('stat-total-tables');
  const statTablesList = document.getElementById('stat-tables-list');
  const statTotalItems = document.getElementById('stat-total-items');
  const statTargetLabel = document.getElementById('stat-target-label');
  const statMasterInfo = document.getElementById('stat-master-info');
  const statMissingCount = document.getElementById('stat-missing-count');
  const statMissingLabel = document.getElementById('stat-missing-label');
  const statMissingFilesTotal = document.getElementById('stat-missing-files-total');
  const statCompletenessPct = document.getElementById('stat-completeness-pct');
  const statCompletenessBar = document.getElementById('stat-completeness-bar');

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
  const modalSelectFolderMode = document.getElementById('modal-select-folder-mode');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const btnCancelModal = document.getElementById('btn-cancel-modal');
  const btnConfirmQueueFail = document.getElementById('btn-confirm-queue-fail');
  const checkCleanOldQueue = document.getElementById('check-clean-old-queue');
  const modalTotalMissingFiles = document.getElementById('modal-total-missing-files');
  const modalTotalMissingKecs = document.getElementById('modal-total-missing-kecs');
  const modalMissingKecsText = document.getElementById('modal-missing-kecs-text');
  const modalMissingTablesText = document.getElementById('modal-missing-tables-text');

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

    // 1. Coba cari match persis Nama dan tipe (misal dallap atau yankb)
    if (cleanTipe && Array.isArray(db)) {
      const matchWithTipe = db.find(item => {
        const nameMatch = (item.Nama || '').toLowerCase() === cleanTable;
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

    // 2. Coba cari match persis Nama di db
    if (Array.isArray(db)) {
      const matchName = db.find(item => (item.Nama || '').toLowerCase() === cleanTable);
      if (matchName && matchName.url) return matchName.url;
    }

    // 3. Fallback di db seberang
    const otherDb = isTahunan ? bulananUrls : tahunanUrls;
    if (Array.isArray(otherDb)) {
      const matchOther = otherDb.find(item => {
        const nameMatch = (item.Nama || '').toLowerCase() === cleanTable;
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
      return `https://newsiga-siga.kemendukbangga.go.id/#/yankbDetail/YanKB-Bulanan-Kec/${tableName}`;
    }
    return `https://newsiga-siga.kemendukbangga.go.id/#/dallapDetail/Dallap-Bulanan/${tableName}`;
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

  // Scope Radio change in Setup
  document.querySelectorAll('input[name="audit-scope"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      auditScope = e.target.value;
      document.querySelectorAll('.radio-pill').forEach(pill => {
        pill.classList.toggle('active', pill.querySelector('input').checked);
      });

      if (auditScope === 'desa_kec') {
        configRowDropdowns.style.display = 'flex';
        configKecCol.style.display = 'block';
      } else if (auditScope === 'desa_kab' || auditScope === 'kec_kab' || auditScope === 'auto') {
        configRowDropdowns.style.display = 'flex';
        configKecCol.style.display = 'none';
      } else {
        configRowDropdowns.style.display = 'none';
        configKecCol.style.display = 'none';
      }
    });
  });

  configKabSelect.addEventListener('change', () => {
    configKab = configKabSelect.value;
    updateKecDropdowns();
  });

  configKecSelect.addEventListener('change', () => {
    configKec = configKecSelect.value;
  });

  document.querySelectorAll('input[name="config-folder-mode"]').forEach(r => {
    r.addEventListener('change', (e) => { folderMode = e.target.value; });
  });

  document.querySelectorAll('input[name="config-expected-tables"]').forEach(r => {
    r.addEventListener('change', (e) => {
      expectedTablesMode = e.target.value;
      customTablesWrap.style.display = expectedTablesMode === 'custom' ? 'block' : 'none';
    });
  });

  inputCustomTables?.addEventListener('input', (e) => {
    customTables = e.target.value.trim();
  });

  // Quick Dashboard Scope Controls
  quickScopeSelect.addEventListener('change', (e) => {
    const val = e.target.value;
    quickKecSelect.style.display = (val === 'desa_kec') ? 'inline-block' : 'none';
  });

  quickKabSelect.addEventListener('change', () => {
    updateKecDropdowns();
  });

  btnApplyQuickScope.addEventListener('click', async () => {
    if (rawSpreadsheetFiles.length === 0) return;
    auditScope = quickScopeSelect.value;
    configKab = quickKabSelect.value;
    configKec = quickKecSelect.value;

    showLoadingState('Menghitung ulang matriks...', 'Menerapkan target wilayah yang dipilih...');
    await new Promise(r => setTimeout(r, 60));
    evaluateAudit();
  });

  btnReconfig.addEventListener('click', () => {
    showDropzoneState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ── 3. File Processing & Drag-Drop ──────────────────────
  btnChooseFolder.addEventListener('click', () => folderInput.click());
  btnReselectFolder.addEventListener('click', () => folderInput.click());

  folderInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    await handleSelectedFiles(files);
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

    showLoadingState('Membaca folder...', 'Menelusuri direktori...');
    try {
      const files = await getFilesFromDataTransfer(items);
      if (files.length === 0) {
        showToast('Tidak ada file Excel (.xlsx / .xls) yang ditemukan di folder ini.', 'info');
        showDropzoneState();
        return;
      }
      await handleSelectedFiles(files);
    } catch (err) {
      console.error('Error membaca drop folder:', err);
      showToast('Gagal membaca folder: ' + err.message, 'danger');
      showDropzoneState();
    }
  });

  async function getFilesFromDataTransfer(items) {
    const files = [];
    async function traverseEntry(entry, path = '') {
      if (entry.isFile) {
        const file = await new Promise(resolve => entry.file(resolve));
        file.customRelativePath = path + file.name;
        files.push(file);
      } else if (entry.isDirectory) {
        const dirReader = entry.createReader();
        const readBatch = () => new Promise(resolve => dirReader.readEntries(resolve));
        let entries;
        do {
          entries = await readBatch();
          for (const child of entries) {
            await traverseEntry(child, path + entry.name + '/');
          }
        } while (entries && entries.length > 0);
      }
    }

    const promises = [];
    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry ? items[i].webkitGetAsEntry() : null;
      if (entry) promises.push(traverseEntry(entry));
    }
    await Promise.all(promises);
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
    btnReselectFolder.style.display = 'none';
    btnReconfig.style.display = 'none';
    btnCopySummary.style.display = 'none';
    btnExportCsv.style.display = 'none';
  }

  function showDashboardState() {
    loadingSection.style.display = 'none';
    dropzoneSection.style.display = 'none';
    dashboardSection.style.display = 'block';
    btnReselectFolder.style.display = 'inline-flex';
    btnReconfig.style.display = 'inline-flex';
    btnCopySummary.style.display = 'inline-flex';
    btnExportCsv.style.display = 'inline-flex';
  }

  async function handleSelectedFiles(files) {
    showLoadingState('Sedang memindai file...', `Memeriksa ${files.length} file...`);
    await new Promise(r => setTimeout(r, 60));

    // Filter spreadsheet
    const validSpreadsheetFiles = files.filter(f => {
      const name = f.name || '';
      return !name.startsWith('.') &&
             !name.startsWith('~$') &&
             /\.(xlsx|xls|csv)$/i.test(name);
    });

    if (validSpreadsheetFiles.length === 0) {
      showToast('Tidak ada file Excel (.xlsx / .xls) yang valid.', 'info');
      showDropzoneState();
      return;
    }

    rawSpreadsheetFiles = validSpreadsheetFiles;

    const samplePath = validSpreadsheetFiles[0].customRelativePath || validSpreadsheetFiles[0].webkitRelativePath || '';
    if (samplePath.includes('/')) {
      folderName = samplePath.split('/')[0];
    } else {
      folderName = 'Folder Pilihan';
    }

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

    // Tipe Submenu (dallap, yankb, pelayanan, elsimil, kbs, bkb, pendaftaran-elsimil)
    let tipe = '';
    if (currentIdx < parts.length) {
      const curToken = parts[currentIdx].toLowerCase();
      const nextToken = (currentIdx + 1 < parts.length) ? parts[currentIdx + 1].toLowerCase() : '';

      // Kasus 'yan-kb': terpecah jadi 'yan' dan 'kb' karena pemisah '-' pada nama file
      if (curToken === 'yan' && nextToken === 'kb') {
        tipe = 'yankb';
        currentIdx += 2; // Lewati kedua token 'yan' dan 'kb'
      } else if (curToken === 'yan' || curToken === 'yankb' || curToken === 'yan_kb' || curToken === 'yan-kb') {
        // Kasus 'yan' yang terpotong dari retry lama atau file dengan label 'yankb'
        tipe = 'yankb';
        currentIdx++;
      } else if (['dallap', 'pelayanan', 'elsimil', 'kbs', 'bkb', 'pendaftaran-elsimil'].includes(curToken)) {
        tipe = curToken;
        currentIdx++;
      }
    }
    if (!tipe) {
      tipe = 'dallap';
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

    // Sisa token: bisa kec saja, atau kec + desa
    const remaining = parts.slice(currentIdx);
    const fullRemainingStr = remaining.join('-');

    let kec = '';
    let desa = '';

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

    // Fallback info dari nama folder orang tua jika kabupaten belum ada
    if (!kab) {
      if (parentDir && !parentDir.startsWith('Tabel')) kab = parentDir;
      else if (grandParentDir && !grandParentDir.startsWith('Tabel')) kab = grandParentDir;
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

  // ── 5. Evaluation & Aggregation Engine ───────────────────
  function evaluateAudit() {
    loadingFill.style.width = '60%';
    loadingDetail.textContent = `Mengurai ${rawSpreadsheetFiles.length} file dan menentukan tingkat wilayah...`;

    parsedFiles = [];
    const tableSet = new Set();
    const detectedKabs = new Map();
    let desaFilesCount = 0;
    let kecFilesCount = 0;
    let kabFilesCount = 0;

    for (const f of rawSpreadsheetFiles) {
      const p = f.customRelativePath || f.webkitRelativePath || f.name;
      const parsed = parseSigaFileName(f.name, p);
      parsed.file = f;
      parsedFiles.push(parsed);

      if (parsed.tableName) tableSet.add(parsed.tableName);
      if (parsed.periode && !detectedPeriode) detectedPeriode = parsed.periode;
      if (parsed.tahun && !detectedTahun) detectedTahun = parsed.tahun;
      if (parsed.tipe && !detectedTipe) detectedTipe = parsed.tipe;

      if (parsed.kabCode) {
        detectedKabs.set(parsed.kabCode, (detectedKabs.get(parsed.kabCode) || 0) + 1);
      }

      if (parsed.fileLevel === 'desa') desaFilesCount++;
      else if (parsed.fileLevel === 'kab') kabFilesCount++;
      else kecFilesCount++;
    }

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
        // Jika file hanya mencakup 1 kabupaten dominan, jadikan kec_kab
        if (topKabCode && detectedKabs.size <= 1) {
          effectiveScope = 'kec_kab';
        } else {
          // File mencakup banyak kabupaten (misal 23 kabupaten se-Aceh seperti contoh/Tabel17)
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
    quickKecSelect.style.display = (effectiveScope === 'desa_kec') ? 'inline-block' : 'none';

    // 2. Tentukan Daftar Tabel Target (Expected Tables)
    const expectedTablesList = new Set();
    tableSet.forEach(t => {
      const norm = normalizeTableName(t);
      if (norm) expectedTablesList.add(norm);
    });

    if (expectedTablesMode === 'tahunan') {
      ['Tabel11', 'Tabel16', 'Tabel17', 'Tabel18', 'Tabel19', 'Tabel20'].forEach(t => expectedTablesList.add(normalizeTableName(t)));
    } else if (expectedTablesMode === 'bulanan') {
      ['Tabel1', 'Tabel2', 'Tabel3', 'Tabel4A', 'Tabel4B', 'Tabel5A', 'Tabel5B', 'Tabel6', 'Tabel7A', 'Tabel7B', 'Tabel7C', 'Tabel8', 'Tabel9', 'Tabel10', 'Tabel11', 'Tabel12', 'Tabel13'].forEach(t => expectedTablesList.add(normalizeTableName(t)));
    } else if (expectedTablesMode === 'custom' && customTables) {
      customTables.split(',').map(s => s.trim()).filter(Boolean).forEach(t => expectedTablesList.add(normalizeTableName(t)));
    }

    detectedTables = Array.from(expectedTablesList).sort(naturalSortTables);

    // Inisialisasi tableSummary
    tableSummary = {};
    for (const t of detectedTables) {
      tableSummary[t] = {
        name: t,
        foundCount: 0,
        missingCount: 0,
        missingEntities: []
      };
    }

    // 3. Bangun Daftar Target Entitas sesuai Scope
    entityMap = {};
    totalMissingFiles = 0;

    const targetEntitiesList = [];

    if (effectiveScope === 'desa_kab') {
      // Semua Desa dalam 1 Kabupaten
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
            isComplete: false
          };
          entityMap[key] = ent;
          targetEntitiesList.push(ent);
        });
      }
    } else if (effectiveScope === 'desa_kec') {
      // Semua Desa dalam 1 Kecamatan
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
            isComplete: false
          };
          entityMap[key] = ent;
          targetEntitiesList.push(ent);
        });
      }
    } else if (effectiveScope === 'kec_kab') {
      // Semua Kecamatan dalam 1 Kabupaten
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
            isComplete: false
          };
          entityMap[key] = ent;
          targetEntitiesList.push(ent);
        });
      }
    } else if (effectiveScope === 'kec_prov') {
      // Seluruh 290 Kecamatan se-Aceh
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
          isComplete: false
        };
        entityMap[key] = ent;
        targetEntitiesList.push(ent);
      });
    } else if (effectiveScope === 'kab_prov') {
      // Seluruh 23 Kabupaten/Kota se-Aceh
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
          isComplete: false
        };
        entityMap[key] = ent;
        targetEntitiesList.push(ent);
      });
    }

    // 4. Petakan File-File Hasil Scan ke Target Entitas
    for (const pf of parsedFiles) {
      const t = pf.tableName;
      if (!t || !tableSummary[t]) continue;

      let targetKey = '';

      if (effectiveScope === 'desa_kab' || effectiveScope === 'desa_kec') {
        // Cari match desa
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
        entityMap[targetKey].tables[t] = {
          name: pf.fileName,
          path: pf.fullPath,
          size: pf.file.size,
          lastModified: pf.file.lastModified
        };
      }
    }

    // 5. Evaluasi Kelengkapan dan Hitung Total Missing
    const allEntities = Object.values(entityMap);

    for (const ent of allEntities) {
      ent.missingTables = [];
      for (const t of detectedTables) {
        if (ent.tables[t]) {
          tableSummary[t].foundCount++;
        } else {
          ent.missingTables.push(t);
          tableSummary[t].missingCount++;
          tableSummary[t].missingEntities.push(ent);
          totalMissingFiles++;
        }
      }
      ent.isComplete = (ent.missingTables.length === 0);
    }

    // Urutkan entitas: yang paling banyak missing di atas, lalu urut kode
    allEntities.sort((a, b) => {
      if (b.missingTables.length !== a.missingTables.length) {
        return b.missingTables.length - a.missingTables.length;
      }
      return (a.fullCode || a.code || '').localeCompare(b.fullCode || b.code || '');
    });

    loadingFill.style.width = '100%';

    // Render Dashboard
    renderDashboard();
    showDashboardState();
    showToast(`Berhasil memindai ${parsedFiles.length} file untuk target ${allEntities.length} entitas.`, 'success');
  }

  // ── 6. Render Dashboard & KPI Metrics ───────────────────
  function renderDashboard() {
    const allEntities = Object.values(entityMap);
    const totalEntities = allEntities.length;
    const missingEntities = allEntities.filter(e => !e.isComplete);
    const completeEntities = allEntities.filter(e => e.isComplete);

    const totalPossibleFiles = totalEntities * detectedTables.length;
    const totalActualFiles = parsedFiles.length;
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
    dashboardScopeSubinfo.textContent = `Target: ${totalEntities} ${targetEntityName} • ${detectedTables.length} Tabel Diharapkan • ${parsedFiles.length} File di Disk`;

    // KPI Values
    statTotalFiles.textContent = parsedFiles.length.toLocaleString('id-ID');
    statFolderName.textContent = folderName;
    statTotalTables.textContent = detectedTables.length;
    statTablesList.textContent = detectedTables.join(', ') || '-';
    statTotalItems.textContent = totalEntities.toLocaleString('id-ID');
    statTargetLabel.textContent = `Total Target ${targetEntityName}`;
    statMasterInfo.textContent = `${scopeBadgeText.replace(/^[^\w]+/, '')}`;

    statMissingCount.textContent = missingEntities.length.toLocaleString('id-ID');
    statMissingLabel.textContent = `${targetEntityName} Kurang File`;
    statMissingFilesTotal.textContent = `${totalMissingFiles.toLocaleString('id-ID')} file belum terunduh`;

    statCompletenessPct.textContent = `${completenessPct}%`;
    statCompletenessBar.style.width = `${completenessPct}%`;

    // Alert Banner
    if (missingEntities.length > 0) {
      alertBanner.className = 'alert-banner';
      alertTitle.textContent = `Ditemukan ${missingEntities.length} ${targetEntityName.toLowerCase()} dengan file kurang (${totalMissingFiles} file)!`;
      alertDesc.innerHTML = `Dari ${detectedTables.length} tabel yang diperiksa, terdapat <strong>${missingEntities.length} ${targetEntityName.toLowerCase()}</strong> yang belum lengkap dengan total <strong>${totalMissingFiles} file .xlsx</strong> yang harus diunduh.`;
      btnCopyMissingOnly.style.display = 'inline-flex';
      btnQueueRetry.style.display = 'inline-flex';
      sectionTopMissing.style.display = 'block';
      if (missingInsightCard) missingInsightCard.style.display = 'block';
    } else {
      alertBanner.className = 'alert-banner all-complete';
      alertTitle.textContent = `🎉 Sempurna! Semua file unduhan telah lengkap 100%!`;
      alertDesc.textContent = `Seluruh ${totalEntities} ${targetEntityName.toLowerCase()} memiliki file lengkap di seluruh ${detectedTables.length} tabel. Tidak ada file yang tertinggal.`;
      btnCopyMissingOnly.style.display = 'none';
      btnQueueRetry.style.display = 'none';
      sectionTopMissing.style.display = 'none';
      if (missingInsightCard) missingInsightCard.style.display = 'none';
    }

    // Tabs
    tabCountMissing.textContent = missingEntities.length;
    tabCountAll.textContent = totalEntities;
    tabCountComplete.textContent = completeEntities.length;

    // Render Section: Top Missing Cards
    renderTopMissingGrid(missingEntities, targetEntityName);

    // Render Section: Table Summary Grid
    renderTableSummaryGrid(totalEntities);

    // Populate Filter Dropdowns in Matrix
    populateFilterDropdowns(allEntities);

    // Render Matrix Table
    renderMatrixTable();
  }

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

      const chipsHtml = ent.missingTables.map(t =>
        `<span class="table-chip-missing">✕ ${t}</span>`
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

    for (const t of detectedTables) {
      const s = tableSummary[t];
      const isComplete = (s.missingCount === 0);
      const pct = totalEntities > 0 ? ((s.foundCount / totalEntities) * 100).toFixed(0) : 100;

      const card = document.createElement('div');
      card.className = `table-summary-card ${isComplete ? 'complete' : 'incomplete'}`;
      card.innerHTML = `
        <div class="table-card-top">
          <span class="table-card-name">${t}</span>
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
      `;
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
        if (fileObj) {
          tbodyHtml += `<td class="cell-center">
            <span class="status-ok" title="Ada: ${fileObj.name} (${fileObj.path})">✅</span>
          </td>`;
        } else {
          tbodyHtml += `<td class="cell-center">
            <span class="status-miss" title="Kurang: File ${t} belum ada untuk wilayah ini">❌</span>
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
    const allEntities = Object.values(entityMap);
    const missingEntities = allEntities.filter(e => !e.isComplete);
    const totalEntities = allEntities.length;
    const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');

    let report = `📊 LAPORAN AUDIT HASIL UNDUHAN TABEL SIGA\n`;
    report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    report += `📁 Folder             : ${folderName}\n`;
    report += `🎯 Mode Audit         : ${dashboardScopeBadge.textContent}\n`;
    report += `📄 Total File Fisik   : ${parsedFiles.length.toLocaleString('id-ID')} file\n`;
    report += `📊 Total Tabel        : ${detectedTables.length} (${detectedTables.join(', ')})\n`;
    report += `🗺️ Total Target       : ${totalEntities}\n`;
    report += `✅ Lengkap            : ${totalEntities - missingEntities.length}\n`;
    report += `❌ Belum Lengkap      : ${missingEntities.length} (${totalMissingFiles} file belum unduh)\n`;
    report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

    if (missingEntities.length > 0) {
      report += `🚨 DAFTAR YANG BELUM LENGKAP:\n`;
      missingEntities.forEach((ent, i) => {
        if (isDesaMode) {
          report += `${i + 1}. [${ent.code}] ${ent.kab} — Kec. ${ent.kec} — Desa ${ent.desa}\n`;
        } else {
          report += `${i + 1}. [${ent.code}] ${ent.kab} — ${ent.kec || ent.kab}\n`;
        }
        report += `   Kurang di ${ent.missingTables.length} Tabel: ${ent.missingTables.join(', ')}\n`;
      });
      report += `\n`;
    }

    report += `📋 RINGKASAN JUMLAH FILE PER TABEL:\n`;
    for (const t of detectedTables) {
      const s = tableSummary[t];
      report += `• ${t.padEnd(10)}: ${s.foundCount}/${totalEntities} file ${s.missingCount > 0 ? `(Kurang ${s.missingCount})` : '✅ Lengkap'}\n`;
    }

    report += `\nDiperiksa otomatis menggunakan SIGA Smart Downloader.`;

    navigator.clipboard.writeText(report).then(() => {
      showToast('Laporan audit berhasil disalin ke clipboard!', 'success');
    }).catch(err => {
      showToast('Gagal menyalin: ' + err.message, 'danger');
    });
  });

  btnCopyMissingOnly.addEventListener('click', () => {
    const missingEntities = Object.values(entityMap).filter(e => !e.isComplete);
    if (missingEntities.length === 0) {
      showToast('Semua data sudah lengkap 100%!', 'info');
      return;
    }

    const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');
    const lines = missingEntities.map((ent, i) => {
      if (isDesaMode) {
        return `${i + 1}. [${ent.code}] ${ent.kab} - Kec. ${ent.kec} - Desa ${ent.desa} (Kurang: ${ent.missingTables.join(', ')})`;
      } else {
        return `${i + 1}. [${ent.code}] ${ent.kab} - ${ent.kec || ent.kab} (Kurang: ${ent.missingTables.join(', ')})`;
      }
    });

    const text = `Daftar ${missingEntities.length} Data Kurang Unduh:\n` + lines.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      showToast(`${missingEntities.length} data kurang berhasil disalin!`, 'success');
    });
  });

  btnExportCsv.addEventListener('click', () => {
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
        row.push(ent.tables[t] ? 'ADA' : 'TIDAK_ADA');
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

  // Modal Queue Retry Handlers
  btnQueueRetry.addEventListener('click', () => {
    const missingItems = [];
    const missingEntityNames = new Set();
    const missingTableSet = new Set();
    const missingKabSet = new Set();

    for (const ent of Object.values(entityMap)) {
      if (ent.isComplete) continue;
      for (const t of ent.missingTables) {
        missingItems.push({ ent, tableName: t });
        missingEntityNames.add(ent.desa || ent.kec || ent.kab || ent.key);
        missingTableSet.add(t);
        if (ent.kab) missingKabSet.add(ent.kab);
      }
    }

    if (missingItems.length === 0) {
      showToast('Semua file unduhan sudah lengkap 100%! Tidak ada yang perlu di-retry.', 'success');
      return;
    }

    if (modalTotalMissingFiles) modalTotalMissingFiles.textContent = missingItems.length;
    if (modalTotalMissingKecs) modalTotalMissingKecs.textContent = missingEntityNames.size;
    if (modalMissingKecsText) modalMissingKecsText.textContent = `${Array.from(missingKabSet).join(', ')} (${missingEntityNames.size} wilayah/desa)`;
    if (modalMissingTablesText) modalMissingTablesText.textContent = Array.from(missingTableSet).sort(naturalSortTables).join(', ');

    // Pre-select struktur folder di modal sesuai pilihan konfigurasi atau riwayat ekstensi
    if (modalSelectFolderMode) {
      if (folderMode !== 'auto') {
        modalSelectFolderMode.value = folderMode;
      } else if (window.chrome && chrome.storage && chrome.storage.local) {
        const isTahunan = detectedPeriode && /^\d{4}$/.test(detectedPeriode);
        chrome.storage.local.get(['folder_mode_tahunan', 'folder_mode_bulanan', 'userPrefs'], (res) => {
          const pref = isTahunan
            ? (res?.folder_mode_tahunan || res?.userPrefs?.folder_mode_tahunan)
            : (res?.folder_mode_bulanan || res?.userPrefs?.folder_mode_bulanan);
          if (pref) modalSelectFolderMode.value = pref;
        });
      }
    }

    if (modalQueueRetry) modalQueueRetry.style.display = 'flex';
  });

  btnCloseModal?.addEventListener('click', () => {
    if (modalQueueRetry) modalQueueRetry.style.display = 'none';
  });

  btnCancelModal?.addEventListener('click', () => {
    if (modalQueueRetry) modalQueueRetry.style.display = 'none';
  });

  btnConfirmQueueFail?.addEventListener('click', async () => {
    const missingItems = [];
    for (const ent of Object.values(entityMap)) {
      if (ent.isComplete) continue;
      for (const t of ent.missingTables) {
        missingItems.push({ ent, tableName: t });
      }
    }

    if (missingItems.length === 0) return;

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
      const isTahunan = detectedPeriode && /^\d{4}$/.test(detectedPeriode);
      const isDesaMode = (activeEffectiveScope === 'desa_kab' || activeEffectiveScope === 'desa_kec');
      const chosenFolderMode = modalSelectFolderMode?.value || (folderMode === 'auto' ? 'kab' : folderMode);

      missingItems.forEach((item, idx) => {
        const ent = item.ent;
        const tableName = item.tableName;
        let tipe = detectedTipe || 'dallap';
        if (tipe === 'yan' || tipe === 'yan-kb' || tipe === 'yan_kb') tipe = 'yankb';

        const targetUrl = findTableUrl(tableName, tipe, isTahunan);
        const urlHash = safeUrlHash(targetUrl);
        const progressKey = `tabdownload_${urlHash}_${idx}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;

        const kabUpper = (ent.kab || '').toUpperCase();
        const kecFormatted = ent.kecCode ? `${ent.kecCode.slice(-2)} - ${(ent.kec || '').toUpperCase()}` : (ent.kec || '').toUpperCase();
        const desaFormatted = isDesaMode ? (ent.desaCode ? `${ent.desaCode} - ${(ent.desa || '').toUpperCase()}` : (ent.desa || '').toUpperCase()) : '';

        const periodeVal = detectedPeriode || (isTahunan ? '2026' : 'Februari');
        const tahunVal = detectedTahun || '2026';
        const jenisLaporanVal = (tipe === 'pelayanan' || tipe === 'yankb') ? 'rekap' : '';

        const renameContext = {
          menu: 'laporan',
          submenu: tipe, // 'yankb' dipastikan utuh (bukan 'yan')
          periode: periodeVal,
          tahun: tahunVal,
          kab: kabUpper,
          kabCode: ent.kabCode || '',
          kec: kecFormatted,
          kecCode: ent.kecCode || '',
          desa: desaFormatted,
          desaCode: ent.desaCode || '',
          jenisLaporan: jenisLaporanVal,
          tabelName: tableName,
          folderMode: chosenFolderMode,
          kotaAsli: kabUpper,
          isBatchKabupaten: true
        };

        const downloadItem = {
          url: targetUrl,
          kota: `${ent.kabCode ? ent.kabCode + ' - ' : ''}${kabUpper}`,
          kecamatan: kecFormatted,
          desa: desaFormatted,
          faskes: desaFormatted,
          kabCode: ent.kabCode || '',
          kecCode: ent.kecCode || '',
          desaCode: ent.desaCode || '',
          sasaran: '',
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
          sasaran: '',
          menu: 'laporan',
          submenu: tipe === 'yankb' ? 'yan-kb' : tipe,
          progressKey: progressKey,
          openDelay: 5,
          folderMode: chosenFolderMode,
          tabelName: tableName,
          kotaAsli: kabUpper,
          isBatchKabupaten: true
        };

        const fileLabel = isDesaMode
          ? `Kurang di disk: ${tableName} (${kabUpper} — ${ent.kec} — ${ent.desa})`
          : `Kurang di disk: ${tableName} (${kabUpper} — ${ent.kec || ent.kab})`;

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
      toSet['auditRetryQueue'] = missingItems.map(m => ({
        code: m.ent.code || m.ent.fullCode,
        kab: m.ent.kab,
        kec: m.ent.kec,
        desa: m.ent.desa || '',
        table: m.tableName
      }));

      await new Promise((resolve, reject) => {
        chrome.storage.local.set(toSet, () => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else resolve();
        });
      });

      if (modalQueueRetry) modalQueueRetry.style.display = 'none';
      showToast(`🎉 Sukses! ${missingItems.length} file kurang dimasukkan ke antrean sebagai GAGAL. Buka popup ekstensi lalu klik 'Retry Semua Gagal'!`, 'success');

      btnQueueRetry.innerHTML = `✅ ${missingItems.length} File di Antrean Ekstensi`;
      btnQueueRetry.style.background = '#059669';
    } catch (err) {
      console.error('Error menyimpan ke antrean:', err);
      showToast('Gagal menyimpan ke antrean: ' + err.message, 'danger');
    } finally {
      btnConfirmQueueFail.disabled = false;
      btnConfirmQueueFail.textContent = '📥 Masukkan ke Antrean Ekstensi (Status Gagal)';
    }
  });

})();
