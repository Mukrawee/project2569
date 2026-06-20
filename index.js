/**
 * EXECUTIVE PROJECT DASHBOARD LOGIC (index.js)
 * Faculty of Education Project Tracking
 */

// 1. Google Sheets Config
const SPREADSHEET_ID = "1QekKOjrL7wqBoUtg1QtDz81xoDCtu9VO8tAaTyXL8KQ";

// 2. Embedded Fallback/Mock Data (Updated with latest project #7)
const FALLBACK_DATA = [
    {
        project: "อบรมเชิงปฏิบัติการสร้างสื่อดิจิทัล",
        owner: "นางสาวอรนุช สมบัติ",
        dept: "วิชาการ",
        budget: 85000,
        spent: 10500,
        remaining: 74500,
        progress: 12.35,
        status: "อยู่ระหว่างดำเนินการ"
    },
    {
        project: "พัฒนาทักษะการเรียนรู้ด้วย AI",
        owner: "นายปกรณ์ อินทรา",
        dept: "วิทยาศาสตร์และเทคโนโลยี",
        budget: 120000,
        spent: 32000,
        remaining: 88000,
        progress: 26.67,
        status: "อยู่ระหว่างดำเนินการ"
    },
    {
        project: "กิจกรรมเรียนรู้ร่วมชุมชน",
        owner: "นางสาวจิตราภรณ์ ทองแท้",
        dept: "สังคมศึกษา",
        budget: 60000,
        spent: 0,
        remaining: 60000,
        progress: 0,
        status: "ยังไม่ดำเนินการ"
    },
    {
        project: "อบรมพัฒนาบุคลากร",
        owner: "นางสาวกฤติยา พลหาญ",
        dept: "งบประมาณและสินทรัพย์",
        budget: 20000,
        spent: 20000,
        remaining: 0,
        progress: 100,
        status: "ดำเนินการแล้ว"
    },
    {
        project: "อบรมภาวะผู้นำให้นักเรียน",
        owner: "นางสาวกฤติยา พลหาญ",
        dept: "วิชาการ",
        budget: 20000,
        spent: 0,
        remaining: 20000,
        progress: 0,
        status: "ยังไม่ดำเนินการ"
    },
    {
        project: "เสริมสร้างศักยภาพครูด้วยนวัตกรรม 2",
        owner: "นางสาวกฤติยา พลหาญ",
        dept: "วิชาการ",
        budget: 20000,
        spent: 10000,
        remaining: 10000,
        progress: 50,
        status: "อยู่ระหว่างดำเนินการ"
    },
    {
        project: "อบรมวิทยาการคำนวน",
        owner: "นางสาวมุกรวี เหรียญทอง",
        dept: "วิชาการ",
        budget: 200000,
        spent: 100000,
        remaining: 100000,
        progress: 80,
        status: "ดำเนินการแล้ว"
    }
];

// 3. Application State
let projectsData = [];     // Raw formatted data
let filteredData = [];     // Data after applying search & filters
let chartInstances = {};   // Active Chart.js instances
let autoRefreshTimer = null;

// Google Sheets JSONP Response Handling
let googleSheetResolve = null;
let googleSheetReject = null;

window.google = {
    visualization: {
        Query: {
            setResponse: function(response) {
                if (googleSheetResolve) {
                    googleSheetResolve(response);
                }
            }
        }
    }
};

// JSONP Fetcher (Bypasses CORS restrictions in browsers)
function fetchGoogleSheetJSONP() {
    return new Promise((resolve, reject) => {
        googleSheetResolve = resolve;
        googleSheetReject = reject;
        
        const scriptId = "google_sheets_script";
        const oldScript = document.getElementById(scriptId);
        if (oldScript) oldScript.remove();
        
        const script = document.createElement("script");
        script.id = scriptId;
        // Query as JSON with timestamp to prevent caching at browser and CDN levels
        script.src = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json&t=${Date.now()}`;
        script.onerror = function(err) {
            reject(new Error("ไม่สามารถดาวน์โหลดสคริปต์ข้อมูลจาก Google Sheets ได้ (ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต)"));
        };
        
        document.body.appendChild(script);
        
        // Timeout after 10 seconds to handle network drops gracefully
        setTimeout(() => {
            if (googleSheetResolve === resolve) {
                googleSheetResolve = null;
                googleSheetReject = null;
                reject(new Error("การเชื่อมต่อฐานข้อมูล Google Sheets หมดเวลา (Timeout 10 วินาที)"));
            }
        }, 10000);
    });
}

// Filter & Sort State
let filters = {
    search: "",
    dept: "",
    status: ""
};

let sortState = {
    key: "budget", // default sorting column
    direction: "desc" // default sorting order
};

// 4. DOM Elements
document.addEventListener("DOMContentLoaded", () => {
    // Initial UI Setup & Load
    initializeDashboard();
    
    // Bind Event Listeners
    document.getElementById("sync-button").addEventListener("click", () => fetchAndRefreshData(true));
    document.getElementById("auto-refresh-toggle").addEventListener("change", handleAutoRefreshToggle);
    document.getElementById("search-input").addEventListener("input", handleSearchInput);
    document.getElementById("filter-department").addEventListener("change", handleFilterChange);
    document.getElementById("filter-status").addEventListener("change", handleFilterChange);
    document.getElementById("btn-reset-filters").addEventListener("click", resetFilters);
    
    // Bind Table Sorting Header Click Event
    const headers = document.querySelectorAll("#projects-table th.sortable");
    headers.forEach(header => {
        header.addEventListener("click", () => {
            const key = header.getAttribute("data-sort");
            handleSort(key);
        });
    });
});

// Initialize Application
async function initializeDashboard() {
    // A. Check Local Storage Cache first
    const cachedData = localStorage.getItem("edu_dashboard_data");
    const cachedTime = localStorage.getItem("edu_dashboard_last_sync");
    
    if (cachedData) {
        try {
            projectsData = JSON.parse(cachedData);
            filteredData = [...projectsData];
            updateSyncStatusIndicator("cached", cachedTime || "ก่อนหน้านี้");
            renderDashboard();
        } catch (e) {
            console.error("Error reading cached data, loading fallback", e);
            loadFallbackData();
        }
    } else {
        loadFallbackData();
    }
    
    // B. Fetch fresh data from Google Sheet
    await fetchAndRefreshData(false);
    
    // C. Setup Auto-Refresh
    handleAutoRefreshToggle();
}

// Load Fallback local data if no cache or offline at start
function loadFallbackData() {
    projectsData = [...FALLBACK_DATA];
    filteredData = [...FALLBACK_DATA];
    updateSyncStatusIndicator("cached", "ข้อมูลจำลอง");
    renderDashboard();
}

// 5. Fetch & Parse Data
async function fetchAndRefreshData(isManualClick = false) {
    const syncButton = document.getElementById("sync-button");
    const syncIcon = document.getElementById("sync-icon");
    const alertBanner = document.getElementById("alert-banner");
    
    // UI Visual Loading State
    if (syncButton && syncIcon) {
        syncButton.disabled = true;
        syncIcon.classList.add("spin");
    }
    
    updateSyncStatusIndicator("connecting", "กำลังดึงข้อมูลล่าสุด...");
    
    try {
        const response = await fetchGoogleSheetJSONP();
        
        if (!response || response.status !== "ok" || !response.table) {
            throw new Error("โครงสร้างข้อมูลที่ดึงมาจาก Google Sheets ไม่ถูกต้อง");
        }
        
        const table = response.table;
        const cols = table.cols;
        const rows = table.rows;
        
        // Find column mapping indices dynamically based on sheet labels
        let mapping = {
            project: -1,
            owner: -1,
            dept: -1,
            budget: -1,
            spent: -1,
            remaining: -1,
            progress: -1,
            status: -1
        };
        
        cols.forEach((col, idx) => {
            if (!col || !col.label) return;
            const label = col.label.trim();
            
            if (label.includes("กลุ่มงาน") || label.includes("ฝ่าย") || label.includes("หน่วยงาน") || label.includes("กลุ่ม")) {
                mapping.dept = idx;
            } else if (label.includes("งบประมาณ") && !label.includes("ใช้") && !label.includes("คงเหลือ")) {
                mapping.budget = idx;
            } else if (label.includes("ใช้ไปแล้ว") || label.includes("เบิกจ่าย") || label.includes("จ่ายไป")) {
                mapping.spent = idx;
            } else if (label.includes("คงเหลือ") || label.includes("เหลือ")) {
                mapping.remaining = idx;
            } else if (label.includes("ความคืบหน้า") || label.includes("คืบหน้า") || label.includes("เปอร์เซ็นต์") || label.includes("%")) {
                mapping.progress = idx;
            } else if (label.includes("สถานะ")) {
                mapping.status = idx;
            } else if (label.includes("โครงการ") || label.includes("แผนงาน") || label.includes("ชื่อโครงการ")) {
                // Ensure we don't accidentally match "รหัสโครงการ" as the name
                if (label !== "รหัสโครงการ") {
                    mapping.project = idx;
                }
            } else if (label.includes("ผู้รับผิดชอบ") || label.includes("ผู้ดำเนิน") || label.includes("เจ้าของ")) {
                mapping.owner = idx;
            }
        });
        
        // Fallbacks if mapping failed
        if (mapping.project === -1) {
            const idx = cols.findIndex(c => c && c.label && c.label.includes("โครงการ") && c.label !== "รหัสโครงการ");
            mapping.project = idx !== -1 ? idx : 1;
        }
        if (mapping.owner === -1) {
            const idx = cols.findIndex(c => c && c.label && c.label.includes("ผู้รับผิดชอบ"));
            mapping.owner = idx !== -1 ? idx : 2;
        }
        if (mapping.dept === -1) mapping.dept = 3;
        if (mapping.budget === -1) mapping.budget = 4;
        if (mapping.spent === -1) mapping.spent = 5;
        if (mapping.remaining === -1) mapping.remaining = 6;
        if (mapping.progress === -1) mapping.progress = 7;
        if (mapping.status === -1) mapping.status = 8;
        
        const freshData = [];
        
        rows.forEach(row => {
            if (!row || !row.c) return;
            
            const getVal = (colIdx) => {
                const cell = row.c[colIdx];
                return (cell && cell.v !== undefined && cell.v !== null) ? cell.v : null;
            };
            
            const projectVal = getVal(mapping.project);
            if (!projectVal || projectVal.toString().trim() === "") return;
            
            const project = projectVal.toString().trim();
            const owner = (getVal(mapping.owner) || "").toString().trim();
            const dept = (getVal(mapping.dept) || "ไม่ระบุ").toString().trim();
            
            const budget = parseFloat(getVal(mapping.budget)) || 0;
            const spent = parseFloat(getVal(mapping.spent)) || 0;
            const remaining = budget - spent;
            
            const progress = parseFloat(getVal(mapping.progress)) || 0;
            const status = (getVal(mapping.status) || "ยังไม่ดำเนินการ").toString().trim();
            
            freshData.push({
                project,
                owner,
                dept,
                budget,
                spent,
                remaining,
                progress,
                status
            });
        });
        
        if (freshData.length === 0) {
            throw new Error("ไม่พบรายการโครงการหลังจากประมวลผลข้อมูล");
        }
        
        // Update state and cache
        projectsData = freshData;
        const now = new Date();
        const timeString = now.toLocaleTimeString("th-TH") + " น.";
        
        localStorage.setItem("edu_dashboard_data", JSON.stringify(projectsData));
        localStorage.setItem("edu_dashboard_last_sync", timeString);
        
        updateSyncStatusIndicator("online", timeString);
        
        // Hide error banner if it was open
        alertBanner.classList.add("hidden");
        
        // Render updated view
        applyFiltersAndSort();
        
    } catch (error) {
        console.error("Sync Error:", error);
        
        // Show error alert banner
        const alertMessage = document.getElementById("alert-message");
        alertMessage.textContent = `ไม่สามารถเชื่อมต่อข้อมูลคลาวด์ได้ในขณะนี้: ${error.message} (กำลังใช้ข้อมูลสำรอง)`;
        alertBanner.classList.remove("hidden");
        
        // If we have cached/offline data, update status indicator
        const cachedTime = localStorage.getItem("edu_dashboard_last_sync") || "ข้อมูลเริ่มต้น";
        updateSyncStatusIndicator("cached", cachedTime);
        
        // Re-render dashboard using current local state
        applyFiltersAndSort();
    } finally {
        // Remove Visual Loading State
        if (syncButton && syncIcon) {
            syncButton.disabled = false;
            syncIcon.classList.remove("spin");
        }
    }
}

// 6. UI Updates and Status Controls
function updateSyncStatusIndicator(state, timeString) {
    const statusDiv = document.getElementById("sync-status");
    const statusText = document.getElementById("status-text");
    const lastSyncSpan = document.getElementById("last-sync-time");
    
    if (!statusDiv) return;
    
    // Clear old status classes
    statusDiv.classList.remove("status-connecting", "status-online", "status-cached");
    
    if (state === "connecting") {
        statusDiv.classList.add("status-connecting");
        statusText.textContent = "กำลังเชื่อมต่อคลาวด์...";
    } else if (state === "online") {
        statusDiv.classList.add("status-online");
        statusText.textContent = "เชื่อมต่อสำเร็จ (คลาวด์)";
        lastSyncSpan.textContent = timeString;
    } else if (state === "cached") {
        statusDiv.classList.add("status-cached");
        statusText.textContent = "โหมดสำรอง (ออฟไลน์)";
        lastSyncSpan.textContent = timeString;
    }
}

function handleAutoRefreshToggle() {
    const toggle = document.getElementById("auto-refresh-toggle");
    
    // Clear old timer if active
    if (autoRefreshTimer) {
        clearInterval(autoRefreshTimer);
        autoRefreshTimer = null;
    }
    
    if (toggle && toggle.checked) {
        // Automatically sync every 5 minutes
        autoRefreshTimer = setInterval(() => {
            fetchAndRefreshData(false);
        }, 5 * 60 * 1000);
        console.log("Auto-Refresh Enabled (every 5 minutes)");
    } else {
        console.log("Auto-Refresh Disabled");
    }
}

// 7. Filtering & Sorting Logic
function handleSearchInput(e) {
    filters.search = e.target.value.toLowerCase().trim();
    applyFiltersAndSort();
}

function handleFilterChange() {
    filters.dept = document.getElementById("filter-department").value;
    filters.status = document.getElementById("filter-status").value;
    applyFiltersAndSort();
}

function resetFilters() {
    document.getElementById("search-input").value = "";
    document.getElementById("filter-department").value = "";
    document.getElementById("filter-status").value = "";
    
    filters = { search: "", dept: "", status: "" };
    applyFiltersAndSort();
}

function handleSort(key) {
    if (sortState.key === key) {
        // Toggle direction
        sortState.direction = sortState.direction === "asc" ? "desc" : "asc";
    } else {
        sortState.key = key;
        sortState.direction = "asc"; // default new column sort direction
    }
    
    // Update sort header icons
    updateSortHeadersUI();
    applyFiltersAndSort();
}

function updateSortHeadersUI() {
    const headers = document.querySelectorAll("#projects-table th.sortable");
    headers.forEach(header => {
        const key = header.getAttribute("data-sort");
        const icon = header.querySelector("i");
        if (key === sortState.key) {
            header.style.color = "var(--primary)";
            header.style.fontWeight = "700";
            if (sortState.direction === "asc") {
                icon.className = "fa-solid fa-sort-up";
            } else {
                icon.className = "fa-solid fa-sort-down";
            }
        } else {
            header.style.color = "";
            header.style.fontWeight = "";
            icon.className = "fa-solid fa-sort";
        }
    });
}

function applyFiltersAndSort() {
    // A. Apply Filtering
    filteredData = projectsData.filter(item => {
        const matchesSearch = 
            item.project.toLowerCase().includes(filters.search) || 
            item.owner.toLowerCase().includes(filters.search);
            
        const matchesDept = filters.dept === "" || item.dept === filters.dept;
        const matchesStatus = filters.status === "" || item.status === filters.status;
        
        return matchesSearch && matchesDept && matchesStatus;
    });
    
    // B. Apply Sorting
    filteredData.sort((a, b) => {
        let valA = a[sortState.key];
        let valB = b[sortState.key];
        
        // Normalize strings for localization/character sorting
        if (typeof valA === "string") {
            valA = valA.toLowerCase();
            valB = valB.toLowerCase();
            return sortState.direction === "asc" 
                ? valA.localeCompare(valB, "th") 
                : valB.localeCompare(valA, "th");
        }
        
        // Standard numerical sort
        return sortState.direction === "asc" ? valA - valB : valB - valA;
    });
    
    // C. Render UI
    renderDashboard();
}

// 8. Render All Dashboard Components
function renderDashboard() {
    renderFilterDropdownOptions();
    renderKPICards();
    renderCharts();
    renderTable();
}

// Render dynamic dropdown filter values based on current unique sheet data
function renderFilterDropdownOptions() {
    const deptDropdown = document.getElementById("filter-department");
    const statusDropdown = document.getElementById("filter-status");
    
    const activeDeptVal = deptDropdown.value;
    const activeStatusVal = statusDropdown.value;
    
    // Get unique values from raw data
    const uniqueDepts = [...new Set(projectsData.map(item => item.dept))].filter(Boolean).sort();
    const uniqueStatuses = [...new Set(projectsData.map(item => item.status))].filter(Boolean).sort();
    
    // Build options
    deptDropdown.innerHTML = '<option value="">ทั้งหมดทุกกลุ่มงาน</option>';
    uniqueDepts.forEach(dept => {
        const selected = dept === activeDeptVal ? "selected" : "";
        deptDropdown.innerHTML += `<option value="${dept}" ${selected}>${dept}</option>`;
    });
    
    statusDropdown.innerHTML = '<option value="">ทั้งหมดทุกสถานะ</option>';
    uniqueStatuses.forEach(status => {
        const selected = status === activeStatusVal ? "selected" : "";
        statusDropdown.innerHTML += `<option value="${status}" ${selected}>${status}</option>`;
    });
}

// Calculate and render financial and summary KPIs
function renderKPICards() {
    const totalProjects = filteredData.length;
    
    let totalBudget = 0;
    let totalSpent = 0;
    let totalProgressSum = 0;
    let completedCount = 0;
    let inProgressCount = 0;
    let notStartedCount = 0;
    
    filteredData.forEach(item => {
        totalBudget += item.budget;
        totalSpent += item.spent;
        totalProgressSum += item.progress;
        
        if (item.status === "ดำเนินการแล้ว") {
            completedCount++;
        } else if (item.status === "อยู่ระหว่างดำเนินการ") {
            inProgressCount++;
        } else {
            notStartedCount++;
        }
    });
    
    const totalRemaining = totalBudget - totalSpent;
    
    // Rates calculations
    const disbursementRate = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;
    const remainingRate = totalBudget > 0 ? (totalRemaining / totalBudget) * 100 : 0;
    const avgProgress = totalProjects > 0 ? (totalProgressSum / totalProjects) : 0;
    
    // Update KPI Card UI values
    document.getElementById("kpi-projects-count").textContent = totalProjects;
    document.getElementById("kpi-projects-breakdown").innerHTML = 
        `กำลังทำ: <span style="font-weight:700; color:var(--warning);">${inProgressCount}</span> | ` +
        `เสร็จสิ้น: <span style="font-weight:700; color:var(--success);">${completedCount}</span> | ` +
        `ยังไม่ทำ: <span style="font-weight:700; color:var(--gray-medium);">${notStartedCount}</span>`;
        
    document.getElementById("kpi-budget-allocated").textContent = formatCurrency(totalBudget);
    
    document.getElementById("kpi-budget-spent").textContent = formatCurrency(totalSpent);
    document.getElementById("kpi-disbursement-rate").textContent = `คิดเป็น: ${disbursementRate.toFixed(2)}% ของงบรวม`;
    
    document.getElementById("kpi-budget-remaining").textContent = formatCurrency(totalRemaining);
    document.getElementById("kpi-remaining-rate").textContent = `คงเหลือ: ${remainingRate.toFixed(2)}% ของงบรวม`;
    
    document.getElementById("kpi-avg-progress").textContent = `${avgProgress.toFixed(2)}%`;
    
    // Set average progress card footer to show weighted progress
    const weightedProgress = totalBudget > 0 ? disbursementRate : 0;
    document.getElementById("card-average-progress").querySelector(".kpi-subtext").textContent = 
        `ความคืบหน้าถ่วงน้ำหนักงบประมาณ: ${weightedProgress.toFixed(2)}%`;
}

// Render dynamic Chart.js charts
function renderCharts() {
    // Destroy existing charts to avoid layout artifacts / duplicates
    if (chartInstances.status) {
        chartInstances.status.destroy();
    }
    if (chartInstances.budget) {
        chartInstances.budget.destroy();
    }
    
    // A. Donut Chart - Project Status Distribution
    const statusCounts = {
        "ดำเนินการแล้ว": 0,
        "อยู่ระหว่างดำเนินการ": 0,
        "ยังไม่ดำเนินการ": 0
    };
    
    filteredData.forEach(item => {
        if (statusCounts[item.status] !== undefined) {
            statusCounts[item.status]++;
        } else {
            statusCounts["ยังไม่ดำเนินการ"]++; // default count
        }
    });
    
    const ctxStatus = document.getElementById("statusChart").getContext("2d");
    chartInstances.status = new Chart(ctxStatus, {
        type: "doughnut",
        data: {
            labels: Object.keys(statusCounts),
            datasets: [{
                data: Object.values(statusCounts),
                backgroundColor: [
                    "#10b981", // ดำเนินการแล้ว (Success Green)
                    "#f59e0b", // อยู่ระหว่างดำเนินการ (Amber Warning)
                    "#64748b"  // ยังไม่ดำเนินการ (Slate Grey)
                ],
                borderWidth: 2,
                borderColor: "#ffffff"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: "bottom",
                    labels: {
                        font: { family: "Sarabun", size: 12 },
                        padding: 15
                    }
                },
                tooltip: {
                    titleFont: { family: "Sarabun", size: 13 },
                    bodyFont: { family: "Sarabun", size: 12 },
                    callbacks: {
                        label: function(context) {
                            const val = context.raw;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
                            return ` ${context.label}: ${val} โครงการ (${pct}%)`;
                        }
                    }
                }
            },
            cutout: "60%"
        }
    });
    
    // B. Grouped Bar Chart - Budget vs Spent by Department
    // Calculate total budget & spent for each unique department in filtered dataset
    const deptStats = {};
    filteredData.forEach(item => {
        const dept = item.dept || "ไม่ระบุ";
        if (!deptStats[dept]) {
            deptStats[dept] = { allocated: 0, spent: 0 };
        }
        deptStats[dept].allocated += item.budget;
        deptStats[dept].spent += item.spent;
    });
    
    const depts = Object.keys(deptStats).sort();
    const allocatedData = depts.map(d => deptStats[d].allocated);
    const spentData = depts.map(d => deptStats[d].spent);
    
    const ctxBudget = document.getElementById("budgetChart").getContext("2d");
    chartInstances.budget = new Chart(ctxBudget, {
        type: "bar",
        data: {
            labels: depts,
            datasets: [
                {
                    label: "งบประมาณที่จัดสรร",
                    data: allocatedData,
                    backgroundColor: "rgba(30, 58, 138, 0.85)", // Navy Blue
                    borderColor: "var(--primary)",
                    borderWidth: 1,
                    borderRadius: 4
                },
                {
                    label: "เบิกจ่ายใช้ไปจริง",
                    data: spentData,
                    backgroundColor: "rgba(249, 115, 22, 0.85)", // Orange/Amber
                    borderColor: "var(--accent)",
                    borderWidth: 1,
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { font: { family: "Sarabun", size: 11 } }
                },
                y: {
                    beginAtZero: true,
                    ticks: {
                        font: { family: "Sarabun", size: 11 },
                        callback: function(value) {
                            return value >= 1000 ? (value / 1000) + "k" : value;
                        }
                    }
                }
            },
            plugins: {
                legend: {
                    position: "bottom",
                    labels: {
                        font: { family: "Sarabun", size: 12 },
                        padding: 15
                    }
                },
                tooltip: {
                    titleFont: { family: "Sarabun", size: 13 },
                    bodyFont: { family: "Sarabun", size: 12 },
                    callbacks: {
                        label: function(context) {
                            return ` ${context.dataset.label}: ${formatCurrency(context.raw)}`;
                        }
                    }
                }
            }
        }
    });
}

// Render dynamic project rows into the table
function renderTable() {
    const tableBody = document.getElementById("projects-table-body");
    const emptyState = document.getElementById("empty-state");
    const filteredCountBadge = document.getElementById("filtered-count");
    
    if (!tableBody) return;
    
    tableBody.innerHTML = "";
    
    // Update total count indicator badge
    filteredCountBadge.textContent = `แสดงผล ${filteredData.length} จาก ${projectsData.length} โครงการ`;
    
    if (filteredData.length === 0) {
        emptyState.classList.remove("hidden");
        return;
    } else {
        emptyState.classList.add("hidden");
    }
    
    filteredData.forEach(item => {
        const row = document.createElement("tr");
        
        // Project Column (Header alignment error mapping)
        const nameCell = document.createElement("td");
        nameCell.className = "project-name-cell";
        nameCell.textContent = item.project;
        row.appendChild(nameCell);
        
        // Owner
        const ownerCell = document.createElement("td");
        ownerCell.className = "owner-cell";
        ownerCell.textContent = item.owner || "-";
        row.appendChild(ownerCell);
        
        // Dept
        const deptCell = document.createElement("td");
        deptCell.className = "dept-cell";
        deptCell.textContent = item.dept;
        row.appendChild(deptCell);
        
        // Budget
        const budgetCell = document.createElement("td");
        budgetCell.className = "text-right font-number";
        budgetCell.textContent = formatCurrency(item.budget);
        row.appendChild(budgetCell);
        
        // Spent
        const spentCell = document.createElement("td");
        spentCell.className = "text-right font-number";
        spentCell.textContent = item.spent > 0 ? formatCurrency(item.spent) : "฿0";
        row.appendChild(spentCell);
        
        // Remaining
        const remainingCell = document.createElement("td");
        remainingCell.className = "text-right font-number";
        remainingCell.textContent = formatCurrency(item.remaining);
        // Highlight in negative red if spent > budget (budget overdrawn)
        if (item.remaining < 0) {
            remainingCell.style.color = "var(--danger)";
            remainingCell.style.fontWeight = "600";
        }
        row.appendChild(remainingCell);
        
        // Progress Bar Cell
        const progressCell = document.createElement("td");
        progressCell.className = "text-center";
        
        const progressVal = item.progress;
        let progressColorClass = "progress-red";
        if (progressVal >= 100) {
            progressColorClass = "progress-green";
        } else if (progressVal >= 75) {
            progressColorClass = "progress-yellow";
        } else if (progressVal >= 25) {
            progressColorClass = "progress-orange";
        }
        
        progressCell.innerHTML = `
            <div class="progress-cell-wrapper" title="คืบหน้า ${progressVal}%">
                <div class="progress-bar-bg">
                    <div class="progress-bar-fill ${progressColorClass}" style="width: ${progressVal}%"></div>
                </div>
                <span class="progress-text">${progressVal}%</span>
            </div>
        `;
        row.appendChild(progressCell);
        
        // Status Badge Cell
        const statusCell = document.createElement("td");
        statusCell.className = "text-center";
        
        let badgeClass = "badge-pending";
        let statusIcon = "fa-solid fa-clock";
        
        if (item.status === "ดำเนินการแล้ว") {
            badgeClass = "badge-completed";
            statusIcon = "fa-solid fa-circle-check";
        } else if (item.status === "อยู่ระหว่างดำเนินการ") {
            badgeClass = "badge-progress";
            statusIcon = "fa-solid fa-arrows-spin spin-slow";
        }
        
        statusCell.innerHTML = `
            <span class="badge ${badgeClass}">
                <i class="${statusIcon}"></i> ${item.status}
            </span>
        `;
        row.appendChild(statusCell);
        
        tableBody.appendChild(row);
    });
}

// 9. Formatting Helper Utilities
function formatCurrency(number) {
    return "฿" + Number(number).toLocaleString("th-TH", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    });
}
