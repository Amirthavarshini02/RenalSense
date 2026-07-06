// Smart Kidney Monitor - Login Authentication
// Handles user authentication, token management, and session persistence

let currentUser = null;
let authToken = null;
let isLoggingOut = false;

/**
 * Initialize login page
 */
document.addEventListener('DOMContentLoaded', function() {
    console.log('Login page initialized');
    
    // Check if already logged in
    const savedToken = localStorage.getItem('authToken');
    const savedUser = localStorage.getItem('currentUser');
    
    if (savedToken && savedUser) {
        // Already logged in - redirect to dashboard
        redirectToDashboard();
    }
    
    // Set focus on email input
    document.getElementById('email').focus();
});

/**
 * Toggle password visibility
 */
function togglePassword() {
    const passwordInput = document.getElementById('password');
    const toggleIcon = document.querySelector('.toggle-icon i');
    
    if (passwordInput.type === 'password') {
        passwordInput.type = 'text';
        toggleIcon.classList.remove('fa-eye');
        toggleIcon.classList.add('fa-eye-slash');
    } else {
        passwordInput.type = 'password';
        toggleIcon.classList.remove('fa-eye-slash');
        toggleIcon.classList.add('fa-eye');
    }
}

/**
 * Handle login form submission
 */
async function handleLogin(event) {
    event.preventDefault();
    
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const userType = document.getElementById('userType').value;
    const rememberMe = document.getElementById('rememberMe').checked;
    
    // Validate
    if (!email || !password) {
        showError('Please enter both email and password');
        return;
    }
    
    // Show loading state
    const loginBtn = document.getElementById('loginBtn');
    loginBtn.disabled = true;
    loginBtn.classList.add('loading');
    
    try {
        // Send login request to server
        const apiUrl = (typeof serverConfig !== 'undefined' && serverConfig.getAPIURL) 
            ? serverConfig.getAPIURL() 
            : location.origin;
        
        const response = await fetch(`${apiUrl}/api/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                email,
                password,
                userType,
                rememberMe
            })
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.message || 'Login failed');
        }
        
        if (data.success && data.token && data.user) {
            // Store token and user info
            authToken = data.token;
            currentUser = data.user;
            
            localStorage.setItem('authToken', authToken);
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            
            // Optional: Store for "remember me"
            if (rememberMe) {
                localStorage.setItem('rememberEmail', email);
            }
            
            // Show success message
            showSuccess('Login successful! Redirecting...');
            
            // Redirect to dashboard after short delay
            setTimeout(() => {
                redirectToDashboard();
            }, 1500);
        } else {
            showError(data.message || 'Login failed');
        }
        
    } catch (error) {
        console.error('Login error:', error);
        showError(error.message || 'An error occurred during login');
    } finally {
        // Reset button state
        loginBtn.disabled = false;
        loginBtn.classList.remove('loading');
    }
}

/**
 * Demo login for testing
 */
async function demoLogin() {
    document.getElementById('email').value = 'test@kidney.com';
    document.getElementById('password').value = 'password';
    document.getElementById('userType').value = 'patient';
    
    // Trigger login
    setTimeout(() => {
        document.getElementById('loginForm').dispatchEvent(new Event('submit'));
    }, 100);
}

/**
 * Show error message
 */
function showError(message) {
    const errorEl = document.getElementById('errorMessage');
    errorEl.textContent = message;
    errorEl.style.display = 'block';
    
    // Hide success message if visible
    document.getElementById('successMessage').style.display = 'none';
    
    // Auto-hide after 5 seconds
    setTimeout(() => {
        errorEl.style.display = 'none';
    }, 5000);
}

/**
 * Show success message
 */
function showSuccess(message) {
    const successEl = document.getElementById('successMessage');
    successEl.textContent = message;
    successEl.style.display = 'block';
    
    // Hide error message if visible
    document.getElementById('errorMessage').style.display = 'none';
}

/**
 * Redirect to appropriate dashboard based on user type
 */
function redirectToDashboard() {
    const userType = currentUser?.userType || 'patient';
    
    switch(userType) {
        case 'doctor':
            window.location.href = 'doctor-dashboard.html';
            break;
        case 'admin':
            window.location.href = 'admin-dashboard.html';
            break;
        case 'patient':
        default:
            window.location.href = 'index.html';
            break;
    }
}

/**
 * Logout function (call from any page)
 */
function logout() {
    if (isLoggingOut) return;
    isLoggingOut = true;

    // Clear storage
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    sessionStorage.clear();

    // Reset globals
    currentUser = null;
    authToken = null;

    // Redirect to login
    window.location.href = 'login.html';
}

/**
 * Get current auth token
 */
function getAuthToken() {
    return authToken || localStorage.getItem('authToken');
}

/**
 * Get current user info
 */
function getCurrentUser() {
    if (currentUser) return currentUser;
    
    const stored = localStorage.getItem('currentUser');
    if (stored) {
        currentUser = JSON.parse(stored);
        return currentUser;
    }
    
    return null;
}

/**
 * Check if user is authenticated
 */
function isAuthenticated() {
    return !!getAuthToken() && !!getCurrentUser();
}

/**
 * Make authenticated API request (adds token to headers)
 */
async function authenticatedFetch(url, options = {}) {
    const token = getAuthToken();
    
    if (!token) {
        throw new Error('Not authenticated. Please login first.');
    }
    
    const headers = {
        ...options.headers,
        'Authorization': `Bearer ${token}`
    };
    
    const response = await fetch(url, {
        ...options,
        headers
    });
    
    // If token expired (401), redirect to login (guard against repeated calls)
    if (response.status === 401) {
        if (!isLoggingOut) {
            isLoggingOut = true;
            logout();
        }
        throw new Error('Session expired. Please login again.');
    }
    
    return response;
}

// Load remembered email if available
document.addEventListener('DOMContentLoaded', function() {
    const rememberedEmail = localStorage.getItem('rememberEmail');
    if (rememberedEmail) {
        document.getElementById('email').value = rememberedEmail;
        document.getElementById('rememberMe').checked = true;
    }
});
