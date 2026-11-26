/* ═══════════════════════════════════════════════════════════════
   VSK Question Bank Management Dashboard Client Logic
   ═══════════════════════════════════════════════════════════════ */

let selectedFile = null;
let currentQuestionPage = 1;
const API_BASE = '/api';

// ─── DOM Elements ─────────────────────────────────────────────
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const selectedFileInfo = document.getElementById('selectedFileInfo');
const fileNameSpan = document.getElementById('fileName');
const fileSizeSpan = document.getElementById('fileSize');
const clearFileBtn = document.getElementById('clearFileBtn');
const btnValidate = document.getElementById('btnValidate');
const btnImport = document.getElementById('btnImport');
const loadingIndicator = document.getElementById('loadingIndicator');
const statusAlert = document.getElementById('statusAlert');
const validationResultsSection = document.getElementById('validationResultsSection');
const adminApiKeyInput = document.getElementById('adminApiKeyInput');

const selectDuplicatePolicy = document.getElementById('selectDuplicatePolicy');
const replaceConfirmWrap = document.getElementById('replaceConfirmWrap');
const checkConfirmReplace = document.getElementById('checkConfirmReplace');

// ─── Initialize ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Persist / restore API key
  const savedKey = localStorage.getItem('vsk_admin_api_key');
  if (savedKey) {
    adminApiKeyInput.value = savedKey;
  }
  adminApiKeyInput.addEventListener('input', () => {
    localStorage.setItem('vsk_admin_api_key', adminApiKeyInput.value.trim());
  });

  checkServerHealth();
  setupTabs();
  setupDropzone();
  setupFormListeners();
  loadExamsFilter();
  loadQuestions(1);
  loadImportHistory();
});

// ─── Health Check ─────────────────────────────────────────────
async function checkServerHealth() {
  const statusEl = document.getElementById('dbHealthStatus');
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    if (data.success && data.data?.database?.connected) {
      statusEl.className = 'status-pill';
      statusEl.innerHTML = `<span class="status-dot"></span><span>DB Connected: ${data.data.database.databaseName}</span>`;
    } else {
      throw new Error(data.message || 'Database not ready');
    }
  } catch (err) {
    statusEl.className = 'status-pill';
    statusEl.style.background = 'rgba(239, 68, 68, 0.15)';
    statusEl.style.borderColor = 'rgba(239, 68, 68, 0.3)';
    statusEl.style.color = '#F87171';
    statusEl.innerHTML = `<span class="status-dot" style="background:#EF4444; box-shadow:none;"></span><span>DB Offline</span>`;
  }
}

// ─── Navigation Tabs ──────────────────────────────────────────
function setupTabs() {
  const tabBtns = document.querySelectorAll('.nav-tab-btn');
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabBtns.forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach((pane) => pane.classList.remove('active'));

      btn.classList.add('active');
      const targetPane = document.getElementById(btn.dataset.tab);
      if (targetPane) targetPane.classList.add('active');

      if (btn.dataset.tab === 'tab-questions') {
        loadExamsFilter();
        loadQuestions(currentQuestionPage);
      } else if (btn.dataset.tab === 'tab-history') {
        loadImportHistory();
      }
    });
  });
}

// ─── Dropzone & File Selection ────────────────────────────────
function setupDropzone() {
  dropzone.addEventListener('click', () => fileInput.click());

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  ['dragleave', 'dragend'].forEach((ev) => {
    dropzone.addEventListener(ev, () => dropzone.classList.remove('dragover'));
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length > 0) {
      handleFileSelected(fileInput.files[0]);
    }
  });

  clearFileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    clearSelectedFile();
  });
}

function handleFileSelected(file) {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    showAlert('Invalid file format. Please upload an Excel workbook (.xlsx).', 'danger');
    return;
  }

  selectedFile = file;
  fileNameSpan.textContent = file.name;
  fileSizeSpan.textContent = `${(file.size / 1024).toFixed(1)} KB`;
  selectedFileInfo.style.display = 'inline-flex';

  btnValidate.disabled = false;
  btnImport.disabled = false;
  hideAlert();
}

function clearSelectedFile() {
  selectedFile = null;
  fileInput.value = '';
  selectedFileInfo.style.display = 'none';
  btnValidate.disabled = true;
  btnImport.disabled = true;
  validationResultsSection.style.display = 'none';
}

function setupFormListeners() {
  selectDuplicatePolicy.addEventListener('change', () => {
    replaceConfirmWrap.style.display =
      selectDuplicatePolicy.value === 'replace_exam' ? 'block' : 'none';
  });

  btnValidate.addEventListener('click', () => handleValidate());
  btnImport.addEventListener('click', () => handleImport());
}

function getAdminApiKey() {
  return adminApiKeyInput.value.trim() || 'vsk_admin_secret_key_2026';
}

// ─── Validate File (Dry-Run) ──────────────────────────────────
async function handleValidate() {
  if (!selectedFile) return;

  setLoading(true, 'Analyzing workbook and validating question rows...');
  hideAlert();

  const formData = new FormData();
  formData.append('file', selectedFile);

  const examName = document.getElementById('inputExamName').value.trim();
  const examYear = document.getElementById('inputExamYear').value.trim();
  if (examName) formData.append('exam_name', examName);
  if (examYear) formData.append('year', examYear);

  try {
    const res = await fetch(`${API_BASE}/question-imports/validate`, {
      method: 'POST',
      body: formData,
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok || !data.success) {
      showAlert(`Validation failed: ${data.message || 'Error parsing workbook'}`, 'danger');
      return;
    }

    renderValidationReport(data.data);
  } catch (err) {
    setLoading(false);
    showAlert(`Network error while validating file: ${err.message}`, 'danger');
  }
}

// ─── Import Questions to Database ─────────────────────────────
async function handleImport() {
  if (!selectedFile) return;

  const mode = document.getElementById('selectMode').value;
  const duplicatePolicy = selectDuplicatePolicy.value;
  const confirmReplace = checkConfirmReplace.checked;

  if (duplicatePolicy === 'replace_exam' && !confirmReplace) {
    showAlert('Please check the confirmation box to replace all existing questions for this exam.', 'warning');
    return;
  }

  setLoading(true, 'Executing transactional database import...');
  hideAlert();

  const formData = new FormData();
  formData.append('file', selectedFile);
  formData.append('mode', mode);
  formData.append('duplicate_policy', duplicatePolicy);
  if (confirmReplace) formData.append('confirm_replace', 'true');

  const examName = document.getElementById('inputExamName').value.trim();
  const examYear = document.getElementById('inputExamYear').value.trim();
  if (examName) formData.append('exam_name', examName);
  if (examYear) formData.append('year', examYear);

  try {
    const res = await fetch(`${API_BASE}/question-imports`, {
      method: 'POST',
      headers: {
        'x-api-key': getAdminApiKey(),
      },
      body: formData,
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok || !data.success) {
      let errDetail = data.message || 'Import failed';
      if (data.errors && data.errors.invalidRows) {
        errDetail += ` (${data.errors.invalidRows.length} invalid rows found)`;
      }
      showAlert(`Import Error: ${errDetail}`, 'danger');
      return;
    }

    showAlert(
      `🎉 Success! ${data.data.importedQuestions} questions successfully imported for exam "${data.data.examName}" (${data.data.examYear || 'N/A'}). Status: ${data.data.status}`,
      'success'
    );

    // Refresh questions and history tabs
    loadExamsFilter();
    loadQuestions(1);
    loadImportHistory();
  } catch (err) {
    setLoading(false);
    showAlert(`Import failed due to network error: ${err.message}`, 'danger');
  }
}

// ─── Render Validation Report ─────────────────────────────────
function renderValidationReport(report) {
  validationResultsSection.style.display = 'block';

  document.getElementById('resExamName').textContent = report.metadata?.exam_name || 'N/A';
  document.getElementById('resExamYear').textContent = report.metadata?.year || 'N/A';

  document.getElementById('kpiTotal').textContent = report.summary.totalRows;
  document.getElementById('kpiValid').textContent = report.summary.validRows;
  document.getElementById('kpiInvalid').textContent = report.summary.invalidRows;
  document.getElementById('kpiWarnings').textContent = report.summary.warningRows;

  // Invalid Rows
  const invalidContainer = document.getElementById('invalidRowsContainer');
  const invalidTbody = document.getElementById('invalidRowsTbody');
  if (report.invalidRows && report.invalidRows.length > 0) {
    invalidContainer.style.display = 'block';
    invalidTbody.innerHTML = report.invalidRows.map((row) => `
      <tr>
        <td><strong>Row ${row.excelRow}</strong></td>
        <td>${row.question_no || '—'}</td>
        <td>${escapeHtml(row.subject || '—')}</td>
        <td style="color: #F87171;">${row.errors.map((e) => `• ${escapeHtml(e)}`).join('<br>')}</td>
      </tr>
    `).join('');
  } else {
    invalidContainer.style.display = 'none';
    invalidTbody.innerHTML = '';
  }

  // Duplicate Warnings
  const dupContainer = document.getElementById('duplicateWarningsContainer');
  const dupList = document.getElementById('duplicateWarningsList');
  if (report.duplicateWarnings && report.duplicateWarnings.length > 0) {
    dupContainer.style.display = 'flex';
    dupList.innerHTML = report.duplicateWarnings.map((w) => `
      <li>${escapeHtml(w.message)} (Row ${w.excelRow})</li>
    `).join('');
  } else {
    dupContainer.style.display = 'none';
  }

  // Preview Cards
  const cardsContainer = document.getElementById('previewCardsList');
  if (report.preview && report.preview.length > 0) {
    cardsContainer.innerHTML = report.preview.map((q) => renderQuestionCardHtml(q, true)).join('');
  } else {
    cardsContainer.innerHTML = '<p style="color: var(--text-muted);">No valid preview questions available.</p>';
  }

  validationResultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ─── Render Question Card Component ───────────────────────────
function renderQuestionCardHtml(q, isPreview = false) {
  const options = q.options || [];
  const correctAnsKey = q.correct_answer || '';

  return `
    <article class="q-preview-card">
      <div class="q-header-row">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="q-badge">Question #${q.question_no || q.question_number}</span>
          <span class="q-subject-pill">${escapeHtml(q.subject || q.subject_name || 'General')}</span>
        </div>
        ${(isPreview && correctAnsKey) ? `
          <span style="font-size: 0.75rem; color: #34D399; font-weight: 700; background: rgba(16, 185, 129, 0.15); padding: 3px 8px; border-radius: 6px;">
            Key: Option ${correctAnsKey}
          </span>
        ` : ''}
      </div>

      ${q.question_en || q.question_text_en ? `
        <div class="q-text-en">${escapeHtml(q.question_en || q.question_text_en)}</div>
      ` : ''}

      ${q.question_hi || q.question_text_hi ? `
        <div class="q-text-hi">🇮🇳 ${escapeHtml(q.question_hi || q.question_text_hi)}</div>
      ` : ''}

      <div class="options-grid">
        ${options.map((opt) => {
          const isCorrect = Boolean(opt.is_correct) || (isPreview && opt.key === correctAnsKey);
          return `
            <div class="opt-pill ${isCorrect ? 'is-correct' : ''}">
              <div class="opt-key-circle">${opt.key || opt.option_key}</div>
              <div style="min-width: 0;">
                ${opt.text_en || opt.option_text_en ? `<div>${escapeHtml(opt.text_en || opt.option_text_en)}</div>` : ''}
                ${opt.text_hi || opt.option_text_hi ? `<div style="color: #93C5FD; font-size: 0.75rem;">${escapeHtml(opt.text_hi || opt.option_text_hi)}</div>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </article>
  `;
}

// ─── Question Bank Explorer ───────────────────────────────────
async function loadExamsFilter() {
  const examSelect = document.getElementById('filterExamSelect');
  try {
    const res = await fetch(`${API_BASE}/exams`);
    const data = await res.json();
    if (data.success && data.data) {
      examSelect.innerHTML = '<option value="">All Exams</option>' +
        data.data.map((e) => `
          <option value="${e.id}">${escapeHtml(e.name)} (${e.year || 'N/A'}) - ${e.total_questions} Qs</option>
        `).join('');
    }
  } catch {}
}

document.getElementById('filterExamSelect').addEventListener('change', () => loadQuestions(1));
document.getElementById('filterSearchInput').addEventListener('input', debounce(() => loadQuestions(1), 350));
document.getElementById('checkShowAnswerKeys').addEventListener('change', () => loadQuestions(currentQuestionPage));
document.getElementById('btnPrevPage').addEventListener('click', () => {
  if (currentQuestionPage > 1) loadQuestions(currentQuestionPage - 1);
});
document.getElementById('btnNextPage').addEventListener('click', () => {
  loadQuestions(currentQuestionPage + 1);
});

async function loadQuestions(page = 1) {
  const container = document.getElementById('questionsExplorerList');
  const examId = document.getElementById('filterExamSelect').value;
  const search = document.getElementById('filterSearchInput').value.trim();
  const showAnswers = document.getElementById('checkShowAnswerKeys').checked;

  const params = new URLSearchParams({ page, limit: 10 });
  if (examId) params.append('examId', examId);
  if (search) params.append('search', search);

  const headers = {};
  if (showAnswers) {
    headers['x-api-key'] = getAdminApiKey();
  }

  container.innerHTML = '<p style="color: var(--text-muted); padding: 20px;">Loading questions...</p>';

  try {
    const res = await fetch(`${API_BASE}/questions?${params.toString()}`, { headers });
    const data = await res.json();

    if (!res.ok || !data.success) {
      container.innerHTML = `<p style="color: #F87171;">Failed to load questions: ${data.message}</p>`;
      return;
    }

    currentQuestionPage = data.pagination.page;
    document.getElementById('pageInfoSpan').textContent = `Page ${data.pagination.page} of ${data.pagination.totalPages || 1} (${data.pagination.total} questions)`;
    document.getElementById('btnPrevPage').disabled = currentQuestionPage <= 1;
    document.getElementById('btnNextPage').disabled = currentQuestionPage >= data.pagination.totalPages;

    if (data.data.length === 0) {
      container.innerHTML = '<p style="color: var(--text-muted); padding: 30px; text-align: center;">No questions found matching your filter criteria.</p>';
      return;
    }

    container.innerHTML = data.data.map((q) => renderQuestionCardHtml(q, false)).join('');
  } catch (err) {
    container.innerHTML = `<p style="color: #F87171;">Error: ${err.message}</p>`;
  }
}

// ─── Import History Tab ───────────────────────────────────────
async function loadImportHistory() {
  const tbody = document.getElementById('historyTbody');
  try {
    const res = await fetch(`${API_BASE}/question-imports?page=1&limit=25`, {
      headers: {
        'x-api-key': getAdminApiKey(),
      },
    });

    const data = await res.json();
    if (!res.ok || !data.success || data.data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 24px;">No import history recorded yet.</td></tr>';
      return;
    }

    tbody.innerHTML = data.data.map((job) => {
      const dt = new Date(job.created_at).toLocaleString('en-IN');
      const examLabel = job.exam_name ? `${job.exam_name} (${job.exam_year || 'N/A'})` : '—';
      const statusClass = job.status || 'processing';

      return `
        <tr>
          <td><strong>#${job.id}</strong></td>
          <td>${escapeHtml(job.file_name || 'upload.xlsx')}</td>
          <td>${escapeHtml(examLabel)}</td>
          <td><span class="status-badge ${statusClass}">${job.status}</span></td>
          <td>${job.total_rows || 0}</td>
          <td style="color: #34D399; font-weight: 600;">${job.imported_rows || 0}</td>
          <td style="${(job.failed_rows > 0) ? 'color: #F87171; font-weight: 600;' : ''}">${job.failed_rows || 0}</td>
          <td style="font-size: 0.75rem; color: var(--text-muted);">${dt}</td>
          <td>
            <button class="btn btn-secondary" style="padding: 4px 10px; font-size: 0.75rem;" onclick="viewJobErrorModal(${job.id})">
              🔍 Inspect Log
            </button>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9" style="color: #F87171; text-align: center;">Error loading history: ${err.message}</td></tr>`;
  }
}

// ─── Modal Inspector ──────────────────────────────────────────
async function viewJobErrorModal(jobId) {
  const modal = document.getElementById('errorDetailsModal');
  const title = document.getElementById('modalTitle');
  const content = document.getElementById('modalErrorContent');

  title.textContent = `Import Job #${jobId} Details & Error Logs`;
  content.textContent = 'Fetching details...';
  modal.style.display = 'flex';

  try {
    const res = await fetch(`${API_BASE}/question-imports/${jobId}`, {
      headers: { 'x-api-key': getAdminApiKey() },
    });
    const data = await res.json();
    if (data.success && data.data) {
      content.textContent = JSON.stringify(data.data, null, 2);
    } else {
      content.textContent = data.message || 'Failed to fetch details.';
    }
  } catch (err) {
    content.textContent = `Error: ${err.message}`;
  }
}

document.getElementById('closeModalBtn').addEventListener('click', () => {
  document.getElementById('errorDetailsModal').style.display = 'none';
});

// ─── Helpers ──────────────────────────────────────────────────
function showAlert(message, type = 'info') {
  statusAlert.style.display = 'flex';
  statusAlert.className = `alert alert-${type}`;
  statusAlert.innerHTML = `<span>${message}</span>`;
  statusAlert.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideAlert() {
  statusAlert.style.display = 'none';
}

function setLoading(isLoading, text = '') {
  loadingIndicator.style.display = isLoading ? 'inline' : 'none';
  if (text) loadingIndicator.textContent = `⏳ ${text}`;
  btnValidate.disabled = isLoading || !selectedFile;
  btnImport.disabled = isLoading || !selectedFile;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function debounce(fn, wait) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}
