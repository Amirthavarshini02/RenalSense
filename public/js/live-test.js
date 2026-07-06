// Live Test Page JavaScript - Real-Time Medical Monitoring

let bioChart, hrChart;
let testActive = false;
let packetCount = 0;
const TOTAL_PACKETS = 180;
let elapsedTime = 0;
let elapsedInterval = null;

// Wait for server config to be available
async function initLiveTest() {
    // Wait for serverConfig to be loaded
    let attempts = 0;
    while (typeof serverConfig === 'undefined' && attempts < 50) {
        await new Promise(resolve => setTimeout(resolve, 100));
        attempts++;
    }
    
    console.log('Live Test Page Loaded');
    console.log('Using server:', serverConfig.getWebSocketURL());
    
    // Initialize charts
    initializeCharts();
    
    // Setup event listeners
    window.startTest = startTest;
    window.stopTest = stopTest;
    window.viewResults = viewResults;
    window.startNewTest = startNewTest;
}

function initializeCharts() {
    // Bioimpedance Chart
    const bioCtx = document.getElementById('bioChart');
    if (!bioCtx) return;
    
    bioChart = new Chart(bioCtx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [{
                label: 'Bioimpedance (100kHz)',
                data: [],
                borderColor: '#1a5db0',
                backgroundColor: 'rgba(26, 93, 176, 0.1)',
                borderWidth: 2,
                tension: 0.4,
                fill: true,
                pointRadius: 3,
                pointBackgroundColor: '#1a5db0'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: { display: true, labels: { font: { size: 12, weight: '500' } } }
            },
            scales: {
                y: { beginAtZero: false, ticks: { font: { size: 10 } } },
                x: { ticks: { font: { size: 10 } } }
            }
        }
    });
    
    // Heart Rate Chart
    const hrCtx = document.getElementById('hrChart');
    if (!hrCtx) return;
    
    hrChart = new Chart(hrCtx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [{
                label: 'Heart Rate (BPM)',
                data: [],
                borderColor: '#2e7d32',
                backgroundColor: 'rgba(46, 125, 50, 0.1)',
                borderWidth: 2,
                tension: 0.4,
                fill: true,
                pointRadius: 3,
                pointBackgroundColor: '#2e7d32'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: { display: true, labels: { font: { size: 12, weight: '500' } } }
            },
            scales: {
                y: { beginAtZero: false, min: 40, max: 120, ticks: { font: { size: 10 } } },
                x: { ticks: { font: { size: 10 } } }
            }
        }
    });
}

function startTest() {
    testActive = true;
    packetCount = 0;
    elapsedTime = 0;
    
    // Hide start button, show stop button
    document.getElementById('startTestBtn').style.display = 'none';
    document.getElementById('stopTestBtn').style.display = 'inline-flex';
    
    // Hide next steps buttons
    document.getElementById('viewResultBtn').style.display = 'none';
    document.getElementById('newTestBtn').style.display = 'none';
    
    // Update status
    const statusBadge = document.getElementById('statusBadge');
    statusBadge.textContent = 'Testing...';
    statusBadge.classList.add('running');
    
    // Reset charts
    if (bioChart) {
        bioChart.data.labels = [];
        bioChart.data.datasets[0].data = [];
        bioChart.update();
    }
    
    if (hrChart) {
        hrChart.data.labels = [];
        hrChart.data.datasets[0].data = [];
        hrChart.update();
    }
    
    // Reset progress
    document.getElementById('packetsReceived').textContent = '0';
    document.getElementById('progressFill').style.width = '0%';
    document.getElementById('progressPercent').textContent = '0%';
    document.getElementById('dataQuality').textContent = '--';
    
    // Reset progress stages
    document.querySelectorAll('.stage').forEach((stage, idx) => {
        stage.classList.remove('active');
        if (idx < 2) {
            const icon = stage.querySelector('i');
            if (icon) icon.className = 'fas fa-circle-check';
        } else if (idx === 2) {
            stage.classList.add('active');
        }
    });
    
    // Generate new test ID
    const newTestId = 'TEST-' + String(Math.floor(Math.random() * 100000)).padStart(5, '0');
    document.querySelector('.metric-value-large').textContent = newTestId;
    
    // Start elapsed time counter
    elapsedInterval = setInterval(updateElapsedTime, 1000);
    
    // Simulate test progression
    simulateTestData();
}

function stopTest() {
    testActive = false;
    
    // Clear intervals
    if (elapsedInterval) {
        clearInterval(elapsedInterval);
    }
    
    // Hide stop button, show start button
    document.getElementById('startTestBtn').style.display = 'inline-flex';
    document.getElementById('stopTestBtn').style.display = 'none';
    
    // Update status
    const statusBadge = document.getElementById('statusBadge');
    statusBadge.textContent = 'Stopped';
    statusBadge.classList.remove('running');
    statusBadge.classList.add('complete');
}

function updateElapsedTime() {
    elapsedTime++;
    const minutes = Math.floor(elapsedTime / 60);
    const seconds = elapsedTime % 60;
    const timeStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    document.getElementById('elapsedTime').textContent = timeStr;
}

function simulateTestData() {
    if (!testActive) return;
    
    // Simulate sensor data every 100ms
    const dataInterval = setInterval(() => {
        if (!testActive) {
            clearInterval(dataInterval);
            return;
        }
        
        // Generate realistic sensor data
        const bioimpedance = 320 + Math.random() * 60;
        const heartRate = 65 + Math.random() * 25;
        const temperature = 36.5 + Math.random() * 1;
        const opticalSignal = 2400 + Math.random() * 200;
        
        // Update metric cards
        document.getElementById('bioimpedance').textContent = bioimpedance.toFixed(1);
        document.getElementById('heartRate').textContent = Math.floor(heartRate);
        document.getElementById('temperature').textContent = temperature.toFixed(1);
        document.getElementById('opticalSignal').textContent = Math.floor(opticalSignal);
        
        // Update metric bars (simulated percentages)
        document.getElementById('bioimpedanceBar').style.width = (45 + Math.random() * 25) + '%';
        document.getElementById('heartRateBar').style.width = (50 + Math.random() * 25) + '%';
        document.getElementById('temperatureBar').style.width = (60 + Math.random() * 25) + '%';
        document.getElementById('opticalBar').style.width = (50 + Math.random() * 25) + '%';
        
        // Update charts periodically
        if (packetCount % 5 === 0) {
            const timeLabel = Math.floor(elapsedTime / 5) + 's';
            
            if (bioChart) {
                bioChart.data.labels.push(timeLabel);
                bioChart.data.datasets[0].data.push(bioimpedance);
                
                if (bioChart.data.labels.length > 25) {
                    bioChart.data.labels.shift();
                    bioChart.data.datasets[0].data.shift();
                }
                
                bioChart.update('none');
            }
            
            if (hrChart) {
                hrChart.data.labels.push(timeLabel);
                hrChart.data.datasets[0].data.push(Math.floor(heartRate));
                
                if (hrChart.data.labels.length > 25) {
                    hrChart.data.labels.shift();
                    hrChart.data.datasets[0].data.shift();
                }
                
                hrChart.update('none');
            }
        }
        
        // Update progress
        packetCount++;
        const percentage = Math.min(100, Math.round((packetCount / TOTAL_PACKETS) * 100));
        const dataQuality = Math.min(100, 75 + (percentage / 100) * 20);
        
        document.getElementById('packetsReceived').textContent = packetCount;
        document.getElementById('progressFill').style.width = percentage + '%';
        document.getElementById('progressPercent').textContent = percentage + '%';
        document.getElementById('dataQuality').textContent = Math.floor(dataQuality) + '%';
        
        // Update progress stages
        if (percentage > 33 && percentage <= 66) {
            document.querySelectorAll('.stage').forEach((stage, idx) => {
                stage.classList.remove('active');
                if (idx < 3) {
                    const icon = stage.querySelector('i');
                    if (icon && idx < 2) icon.className = 'fas fa-circle-check';
                }
                if (idx === 3) {
                    stage.classList.add('active');
                }
            });
        }
        
        // Complete test when all packets received
        if (packetCount >= TOTAL_PACKETS) {
            clearInterval(dataInterval);
            completeTest();
        }
    }, 100);
}

function completeTest() {
    testActive = false;
    
    if (elapsedInterval) {
        clearInterval(elapsedInterval);
    }
    
    // Hide stop button, show start button
    document.getElementById('startTestBtn').style.display = 'inline-flex';
    document.getElementById('stopTestBtn').style.display = 'none';
    
    // Update status
    const statusBadge = document.getElementById('statusBadge');
    statusBadge.textContent = 'Complete';
    statusBadge.classList.remove('running');
    statusBadge.classList.add('complete');
    
    // Update progress to 100%
    document.getElementById('progressFill').style.width = '100%';
    document.getElementById('progressPercent').textContent = '100%';
    
    // Show completion buttons
    setTimeout(() => {
        document.getElementById('viewResultBtn').style.display = 'inline-flex';
        document.getElementById('newTestBtn').style.display = 'inline-flex';
        
        // Update final progress stage
        document.querySelectorAll('.stage').forEach((stage, idx) => {
            stage.classList.remove('active');
            const icon = stage.querySelector('i');
            if (icon) icon.className = 'fas fa-circle-check';
        });
    }, 500);
}

function viewResults() {
    window.location.href = 'result.html';
}

function startNewTest() {
    startTest();
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', initLiveTest);
