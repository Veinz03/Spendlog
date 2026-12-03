const currencyFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2
});
const PAGE_SIZE = 5;
const TRANSACTION_PAGE_SIZE = 10;
const REPORT_PREVIEW_SIZE = 5;

let transactionPage = 1;
let categoryPage = 1;
let dailyReportExpanded = false;
let monthlyReportExpanded = false;
let dailyAnalyticsRows = [];
let monthlyAnalyticsRows = [];
let activeAnalyticsType = 'daily';
let analyticsResizeFrame = 0;

const form = document.getElementById('expense-form');
const dateInput = document.getElementById('date');
const descInput = document.getElementById('description');
const catInput = document.getElementById('category');
const amountInput = document.getElementById('amount');
const formStatus = document.getElementById('form-status');

const startDateInput = document.getElementById('start-date');
const endDateInput = document.getElementById('end-date');
const applyFilterBtn = document.getElementById('apply-filter-btn');
const resetFilterBtn = document.getElementById('reset-filter-btn');
const filterStatus = document.getElementById('filter-status');
const sidebar = document.getElementById('app-sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const expenseDialog = document.getElementById('expense-dialog');
const closeExpenseDialog = document.getElementById('close-expense-dialog');
const expenseFields = {
  date: document.getElementById('date-error'),
  description: document.getElementById('description-error'),
  category: document.getElementById('category-error'),
  amount: document.getElementById('amount-error')
};

function localDateString() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function setTodayDefault() {
  dateInput.min = localDateString();
  dateInput.value = dateInput.min;
}

function updateDateRangeConstraints() {
  endDateInput.min = startDateInput.value;
  startDateInput.max = endDateInput.value;
}

function validateExpense() {
  const amount = Number(amountInput.value);
  const errors = {
    date: !dateInput.value
      ? 'Choose an expense date.'
      : dateInput.value < dateInput.min
        ? 'Date cannot be in the past.'
        : '',
    description: !descInput.value.trim()
      ? 'Enter a description.'
      : descInput.value.trim().length > 1000
        ? 'Description must be 1,000 characters or fewer.'
        : '',
    category: !catInput.value.trim()
      ? 'Enter a category.'
      : catInput.value.trim().toLowerCase() === 'dropout'
        ? 'Dropout is not an available category.'
        : '',
    amount: !amountInput.value
      ? 'Enter an amount.'
      : !Number.isInteger(amount) || amount < 1
        ? 'Amount must be a whole number between 1 and 9,999,999,999.'
        : amount > Number(amountInput.max)
          ? 'Amount exceeds the maximum supported value.'
          : ''
  };

  Object.keys(errors).forEach(key => {
    expenseFields[key].textContent = errors[key];
    document.getElementById(key).setAttribute('aria-invalid', String(Boolean(errors[key])));
  });
  return Object.values(errors).every(error => !error);
}

function clearExpenseErrors() {
  Object.keys(expenseFields).forEach(key => {
    expenseFields[key].textContent = '';
    document.getElementById(key).setAttribute('aria-invalid', 'false');
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatMonthLabel(ym) {
  const [year, month] = ym.split('-');
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
}

async function loadDashboard() {
  const params = new URLSearchParams();
  if (startDateInput.value) params.set('start', startDateInput.value);
  if (endDateInput.value) params.set('end', endDateInput.value);

  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`/api/dashboard${query}`);
  if (!res.ok) throw new Error('Failed to load dashboard data.');
  const data = await res.json();

  renderSummary(data.expenses, data.reports.category);
  renderSpendingChart(data.reports.daily);
  renderCategoryDonut(data.reports.category);
  renderExpensesTable(data.expenses);
  renderCategoryReport(data.reports.category);
  renderDailyReport(data.reports.daily);
  renderMonthlyReport(data.reports.monthly);
  renderAnalyticsChart(data.reports.daily, data.reports.monthly);
}

function renderSummary(expenses, categories) {
  const month = localDateString().slice(0, 7);
  const total = expenses.reduce((sum, item) => sum + Number(item.amount), 0);
  const monthTotal = expenses.reduce((sum, item) => {
    return item.date.slice(0, 7) === month ? sum + Number(item.amount) : sum;
  }, 0);

  document.getElementById('summary-total').textContent = currencyFormatter.format(total);
  document.getElementById('summary-month').textContent = currencyFormatter.format(monthTotal);
  document.getElementById('summary-count').textContent = expenses.length.toLocaleString('en-PH');
  document.getElementById('summary-category').textContent = categories.length
    ? categories[0].category
    : 'No data';
  document.getElementById('transaction-count-label').textContent =
    `${expenses.length.toLocaleString('en-PH')} recorded`;
}

function formatChartDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? escapeHtml(value)
    : escapeHtml(date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }));
}

function renderSpendingChart(rows) {
  const chart = document.getElementById('spending-chart');
  if (!rows.length) {
    chart.innerHTML = '<p class="empty-chart">No daily spending data for this date range.</p>';
    return;
  }

  const points = rows.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const values = points.map(row => Math.max(0, Number(row.total) || 0));
  const maxValue = Math.max(...values, 1);
  const plot = { left: 78, right: 700, top: 24, bottom: 220 };
  const coordinates = values.map((value, index) => ({
    x: plot.left + (points.length === 1 ? 0 : index * (plot.right - plot.left) / (points.length - 1)),
    y: plot.bottom - value / maxValue * (plot.bottom - plot.top)
  }));
  const polyline = coordinates.map(point => `${point.x},${point.y}`).join(' ');
  const gridLines = [0, 1, 2, 3].map(index => {
    const y = plot.top + index * (plot.bottom - plot.top) / 3;
    const labelValue = maxValue * (1 - index / 3);
    const label = new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 }).format(labelValue);
    return `<g class="chart-gridline"><line x1="${plot.left}" y1="${y}" x2="${plot.right}" y2="${y}"></line><text x="${plot.left - 10}" y="${y + 4}" text-anchor="end">${escapeHtml(label)}</text></g>`;
  }).join('');
  const circles = coordinates.map((point, index) => `
    <circle class="chart-point" cx="${point.x}" cy="${point.y}" r="4">
      <title>${formatChartDate(points[index].date)}: ${escapeHtml(currencyFormatter.format(values[index]))}</title>
    </circle>
  `).join('');
  const labelIndexes = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);
  const labels = points.map((row, index) => labelIndexes.has(index)
    ? `<text class="chart-date-label" x="${coordinates[index].x}" y="253" text-anchor="middle">${formatChartDate(row.date)}</text>`
    : '').join('');

  chart.innerHTML = `
    <svg class="spending-svg" viewBox="0 0 720 270" role="img" aria-label="Daily spending line chart">
      ${gridLines}
      <polyline class="spending-line" points="${polyline}"></polyline>
      ${circles}
      ${labels}
    </svg>
  `;
}

function renderCategoryDonut(rows) {
  const donut = document.getElementById('category-donut');
  if (!rows.length) {
    donut.innerHTML = '<p class="empty-chart">No category data for this date range.</p>';
    return;
  }

  const total = rows.reduce((sum, row) => sum + Number(row.total), 0);
  const circumference = 2 * Math.PI * 58;
  let offset = 0;
  const segments = rows.map((row, index) => {
    const value = Number(row.total) || 0;
    const length = total > 0 ? circumference * value / total : 0;
    const segment = `<circle class="donut-segment chart-color-${index % 5}" cx="90" cy="90" r="58" stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}"><title>${escapeHtml(row.category)}: ${escapeHtml(currencyFormatter.format(value))}</title></circle>`;
    offset += length;
    return segment;
  }).join('');
  donut.innerHTML = `
    <div class="donut-visual">
      <svg class="donut-svg" viewBox="0 0 180 180" role="img" aria-label="Spending breakdown by category">${segments}</svg>
      <div class="donut-center"><strong>${escapeHtml(currencyFormatter.format(total))}</strong><span>Total spent</span></div>
    </div>
  `;
}

function renderPagination(containerId, itemCount, currentPage, onPageChange, pageSize = PAGE_SIZE) {
  const container = document.getElementById(containerId);
  const pageCount = Math.ceil(itemCount / pageSize);
  const page = Math.min(Math.max(currentPage, 1), Math.max(pageCount, 1));

  if (pageCount <= 1) {
    container.innerHTML = '';
    return page;
  }

  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, itemCount);
  container.innerHTML = `
    <span class="pagination-summary">Showing ${firstItem}–${lastItem} of ${itemCount}</span>
    <div class="pagination-buttons">
      <button type="button" class="btn-secondary pagination-button" data-page="${page - 1}" aria-label="Previous page" ${page === 1 ? 'disabled' : ''}>Previous</button>
      <span class="page-indicator" aria-current="page">Page ${page} of ${pageCount}</span>
      <button type="button" class="btn-secondary pagination-button" data-page="${page + 1}" aria-label="Next page" ${page === pageCount ? 'disabled' : ''}>Next</button>
    </div>
  `;
  container.querySelectorAll('.pagination-button:not(:disabled)').forEach(button => {
    button.addEventListener('click', () => onPageChange(Number(button.dataset.page)));
  });
  return page;
}

function renderExpensesTable(expenses) {
  const tbody = document.getElementById('expenses-table-body');
  if (!expenses.length) {
    transactionPage = 1;
    tbody.innerHTML = `<tr><td colspan="4" class="empty-row">No expenses recorded yet.</td></tr>`;
    document.getElementById('transactions-pagination').innerHTML = '';
    return;
  }

  transactionPage = renderPagination(
    'transactions-pagination',
    expenses.length,
    transactionPage,
    page => {
      transactionPage = page;
      renderExpensesTable(expenses);
    },
    TRANSACTION_PAGE_SIZE
  );
  const pageExpenses = expenses.slice(
    (transactionPage - 1) * TRANSACTION_PAGE_SIZE,
    transactionPage * TRANSACTION_PAGE_SIZE
  );
  tbody.innerHTML = pageExpenses.map(item => `
    <tr>
      <td>${escapeHtml(item.date)}</td>
      <td><span class="description-cell">${escapeHtml(item.description)}</span></td>
      <td>${escapeHtml(item.category)}</td>
      <td class="num">${currencyFormatter.format(item.amount)}</td>
    </tr>
  `).join('');
}

function renderCategoryReport(rows) {
  const tbody = document.getElementById('category-report-body');
  if (!rows.length) {
    categoryPage = 1;
    tbody.innerHTML = `<tr><td colspan="2" class="empty-row">No data in range.</td></tr>`;
    document.getElementById('category-pagination').innerHTML = '';
    return;
  }

  categoryPage = renderPagination(
    'category-pagination',
    rows.length,
    categoryPage,
    page => {
      categoryPage = page;
      renderCategoryReport(rows);
    }
  );
  const pageRows = rows.slice((categoryPage - 1) * PAGE_SIZE, categoryPage * PAGE_SIZE);
  tbody.innerHTML = pageRows.map((row, index) => `
    <tr>
      <td><span class="category-table-label"><span class="legend-swatch chart-color-${((categoryPage - 1) * PAGE_SIZE + index) % 5}" aria-hidden="true"></span>${escapeHtml(row.category)}</span></td>
      <td class="num">${currencyFormatter.format(row.total)}</td>
    </tr>
  `).join('');
}

function renderDailyReport(rows) {
  const tbody = document.getElementById('daily-report-body');
  if (!rows.length) {
    dailyReportExpanded = false;
    tbody.innerHTML = `<tr><td colspan="2" class="empty-row">No data in range.</td></tr>`;
    renderReportToggle('daily-report-toggle', 'daily-report-body', 0, false);
    return;
  }

  if (rows.length <= REPORT_PREVIEW_SIZE) dailyReportExpanded = false;
  const visibleRows = dailyReportExpanded ? rows : rows.slice(0, REPORT_PREVIEW_SIZE);
  tbody.innerHTML = visibleRows.map(row => `
    <tr>
      <td>${escapeHtml(row.date)}</td>
      <td class="num">${currencyFormatter.format(row.total)}</td>
    </tr>
  `).join('');
  renderReportToggle('daily-report-toggle', 'daily-report-body', rows.length, dailyReportExpanded, () => {
    dailyReportExpanded = !dailyReportExpanded;
    renderDailyReport(rows);
  });
}

function renderMonthlyReport(rows) {
  const tbody = document.getElementById('monthly-report-body');
  if (!rows.length) {
    monthlyReportExpanded = false;
    tbody.innerHTML = `<tr><td colspan="2" class="empty-row">No data in range.</td></tr>`;
    renderReportToggle('monthly-report-toggle', 'monthly-report-body', 0, false);
    return;
  }

  if (rows.length <= REPORT_PREVIEW_SIZE) monthlyReportExpanded = false;
  const visibleRows = monthlyReportExpanded ? rows : rows.slice(0, REPORT_PREVIEW_SIZE);
  tbody.innerHTML = visibleRows.map(row => `
    <tr>
      <td>${escapeHtml(formatMonthLabel(row.month))}</td>
      <td class="num">${currencyFormatter.format(row.total)}</td>
    </tr>
  `).join('');
  renderReportToggle('monthly-report-toggle', 'monthly-report-body', rows.length, monthlyReportExpanded, () => {
    monthlyReportExpanded = !monthlyReportExpanded;
    renderMonthlyReport(rows);
  });
}

function renderReportToggle(containerId, bodyId, itemCount, isExpanded, onToggle) {
  const container = document.getElementById(containerId);
  if (itemCount <= REPORT_PREVIEW_SIZE) {
    container.innerHTML = '';
    return;
  }

  const label = isExpanded ? 'Show less' : `Show all (${itemCount - REPORT_PREVIEW_SIZE} more)`;
  container.innerHTML = `<button type="button" class="report-toggle-button" aria-controls="${bodyId}" aria-expanded="${isExpanded}">${label}</button>`;
  container.querySelector('button').addEventListener('click', onToggle);
}

function chartLabelIndexes(length, maxLabels) {
  const labelCount = Math.min(length, maxLabels);
  return new Set(Array.from({ length: labelCount }, (_, index) => (
    Math.round(index * (length - 1) / Math.max(labelCount - 1, 1))
  )));
}

function smoothLinePath(points) {
  if (!points.length) return '';
  let path = `M ${points[0].x},${points[0].y}`;

  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[Math.max(index - 1, 0)];
    const current = points[index];
    const next = points[index + 1];
    const following = points[Math.min(index + 2, points.length - 1)];
    const controlOne = {
      x: current.x + (next.x - previous.x) / 6,
      y: current.y + (next.y - previous.y) / 6
    };
    const controlTwo = {
      x: next.x - (following.x - current.x) / 6,
      y: next.y - (following.y - current.y) / 6
    };
    path += ` C ${controlOne.x},${controlOne.y} ${controlTwo.x},${controlTwo.y} ${next.x},${next.y}`;
  }

  return path;
}

function renderAnalyticsChart(dailyRows, monthlyRows) {
  if (dailyRows && monthlyRows) {
    dailyAnalyticsRows = dailyRows;
    monthlyAnalyticsRows = monthlyRows;
  }

  const chart = document.getElementById('analytics-chart');
  const type = activeAnalyticsType;
  const buttons = document.querySelectorAll('.analytics-tab');
  buttons.forEach(button => {
    const isActive = button.dataset.chartType === type;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });

  const rows = type === 'daily' ? dailyAnalyticsRows : monthlyAnalyticsRows;
  if (!rows.length) {
    chart.innerHTML = `<p class="empty-chart">No ${type} totals for this date range.</p>`;
    return;
  }

  const sortedRows = rows.slice().sort((a, b) => {
    const first = type === 'daily' ? a.date : a.month;
    const second = type === 'daily' ? b.date : b.month;
    return first.localeCompare(second);
  });
  const values = sortedRows.map(row => Math.max(0, Number(row.total) || 0));
  const maxValue = values.reduce((max, value) => Math.max(max, value), 1);
  const width = Math.max(chart.clientWidth, 240);
  const height = 280;
  const plot = { left: 112, right: width - 18, top: 24, bottom: 224 };
  const plotWidth = plot.right - plot.left;
  const plotHeight = plot.bottom - plot.top;
  const xForIndex = index => plot.left + (
    sortedRows.length === 1 ? plotWidth / 2 : index * plotWidth / (sortedRows.length - 1)
  );
  const yForValue = value => plot.bottom - value / maxValue * plotHeight;
  const coordinates = values.map((value, index) => ({
    x: type === 'daily'
      ? xForIndex(index)
      : plot.left + (index + 0.5) * plotWidth / sortedRows.length,
    y: yForValue(value)
  }));
  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const ratio = 1 - index / 4;
    const y = plot.top + index * plotHeight / 4;
    return `<g class="analytics-gridline"><line x1="${plot.left}" y1="${y}" x2="${plot.right}" y2="${y}"></line><text class="analytics-axis-label" x="${plot.left - 8}" y="${y + 3}" text-anchor="end">${escapeHtml(currencyFormatter.format(maxValue * ratio))}</text></g>`;
  }).join('');
  const labelIndexes = chartLabelIndexes(sortedRows.length, width < 400 ? 3 : 5);
  const dateLabels = sortedRows.map((row, index) => {
    if (!labelIndexes.has(index)) return '';
    const label = type === 'daily'
      ? formatChartDate(row.date)
      : escapeHtml(new Date(`${row.month}-01T00:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        year: '2-digit'
      }));
    return `<text class="analytics-axis-label analytics-date-label" x="${coordinates[index].x}" y="${plot.bottom + 27}" text-anchor="middle">${label}</text>`;
  }).join('');

  let chartMarks;
  if (type === 'daily') {
    const line = smoothLinePath(coordinates);
    const area = `${line} L ${coordinates[coordinates.length - 1].x},${plot.bottom} L ${coordinates[0].x},${plot.bottom} Z`;
    const points = coordinates.map((point, index) => `
      <circle class="analytics-point" cx="${point.x}" cy="${point.y}" r="3.5" tabindex="0">
        <title>${escapeHtml(sortedRows[index].date)}: ${escapeHtml(currencyFormatter.format(values[index]))}</title>
      </circle>
    `).join('');
    chartMarks = `<path class="analytics-area" d="${area}"></path><path class="analytics-line" d="${line}"></path>${points}`;
  } else {
    chartMarks = coordinates.map((point, index) => {
      const barWidth = Math.min(42, plotWidth / sortedRows.length * 0.68);
      const barHeight = plot.bottom - point.y;
      const monthLabel = formatMonthLabel(sortedRows[index].month);
      return `<rect class="analytics-bar" x="${point.x - barWidth / 2}" y="${point.y}" width="${barWidth}" height="${barHeight}" rx="3" tabindex="0"><title>${escapeHtml(monthLabel)}: ${escapeHtml(currencyFormatter.format(values[index]))}</title></rect>`;
    }).join('');
  }

  chart.innerHTML = `
    <svg class="analytics-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${type === 'daily' ? 'Daily totals area chart' : 'Monthly totals bar chart'}">
      ${gridLines}
      ${chartMarks}
      ${dateLabels}
    </svg>
  `;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formStatus.textContent = '';
  if (!validateExpense()) {
    formStatus.textContent = 'Please correct the highlighted fields.';
    return;
  }

  const payload = {
    date: dateInput.value,
    description: descInput.value.trim(),
    category: catInput.value.trim(),
    amount: Number(amountInput.value)
  };

  try {
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const result = await res.json();
    if (!res.ok) {
      formStatus.textContent = result.error || 'Failed to save expense.';
      return;
    }

    descInput.value = '';
    amountInput.value = '';
    catInput.value = '';
    transactionPage = 1;
    categoryPage = 1;
    clearExpenseErrors();
    formStatus.textContent = 'Expense recorded.';
    try {
      await loadDashboard();
    } catch (err) {
      formStatus.textContent = 'Expense recorded, but dashboard data could not be refreshed.';
    }
  } catch (err) {
    formStatus.textContent = 'Network error while saving expense.';
  }
});

form.addEventListener('input', () => {
  if (formStatus.textContent === 'Please correct the highlighted fields.') {
    validateExpense();
    if (Object.values(expenseFields).every(field => !field.textContent)) formStatus.textContent = '';
  }
});

function setSidebarOpen(isOpen) {
  sidebar.classList.toggle('is-open', isOpen);
  sidebarToggle.setAttribute('aria-expanded', String(isOpen));
  sidebarToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
}

sidebarToggle.addEventListener('click', () => {
  setSidebarOpen(!sidebar.classList.contains('is-open'));
});

function openExpenseDialog() {
  setSidebarOpen(false);
  if (!expenseDialog.open) expenseDialog.showModal();
  dateInput.focus();
}

document.querySelectorAll('[data-open-expense-dialog]').forEach(button => {
  button.addEventListener('click', openExpenseDialog);
});
document.getElementById('open-expense-dialog').addEventListener('click', openExpenseDialog);
closeExpenseDialog.addEventListener('click', () => expenseDialog.close());
expenseDialog.addEventListener('click', event => {
  if (event.target === expenseDialog) expenseDialog.close();
});

document.querySelectorAll('.analytics-tab').forEach(button => {
  button.addEventListener('click', () => {
    activeAnalyticsType = button.dataset.chartType;
    renderAnalyticsChart();
  });
});

window.addEventListener('resize', () => {
  if (analyticsResizeFrame) cancelAnimationFrame(analyticsResizeFrame);
  analyticsResizeFrame = requestAnimationFrame(() => {
    analyticsResizeFrame = 0;
    renderAnalyticsChart();
  });
});

document.querySelectorAll('.sidebar-nav .nav-link').forEach(link => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.sidebar-nav .nav-link').forEach(navLink => {
      navLink.classList.remove('is-active');
      navLink.removeAttribute('aria-current');
    });
    link.classList.add('is-active');
    link.setAttribute('aria-current', 'page');
    setSidebarOpen(false);
  });
});

document.addEventListener('click', event => {
  if (sidebar.classList.contains('is-open')
      && !sidebar.contains(event.target)
      && !sidebarToggle.contains(event.target)) {
    setSidebarOpen(false);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') setSidebarOpen(false);
});

startDateInput.addEventListener('input', () => {
  updateDateRangeConstraints();
  filterStatus.textContent = '';
});
endDateInput.addEventListener('input', () => {
  updateDateRangeConstraints();
  filterStatus.textContent = '';
});

applyFilterBtn.addEventListener('click', async () => {
  filterStatus.textContent = '';
  if (startDateInput.value && endDateInput.value && startDateInput.value > endDateInput.value) {
    filterStatus.textContent = 'Start Date cannot be later than End Date.';
    return;
  }
  categoryPage = 1;
  try {
    await loadDashboard();
  } catch (err) {
    filterStatus.textContent = 'Unable to load reports. Please try again.';
  }
});

resetFilterBtn.addEventListener('click', async () => {
  startDateInput.value = '';
  endDateInput.value = '';
  updateDateRangeConstraints();
  filterStatus.textContent = '';
  categoryPage = 1;
  try {
    await loadDashboard();
  } catch (err) {
    filterStatus.textContent = 'Unable to load reports. Please try again.';
  }
});

// Initialize
setTodayDefault();
updateDateRangeConstraints();
loadDashboard().catch(() => {
  filterStatus.textContent = 'Unable to load dashboard data. Please refresh the page.';
});