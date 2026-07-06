// Smart Kidney Monitoring Chatbot
// Uses AI API to generate personalized health tips based on patient results

let patientResults = null;
let conversationHistory = [];
let isLoading = false;

// Initialize chatbot on page load
document.addEventListener('DOMContentLoaded', async function() {
    console.log('Chatbot initialized');
    
    // Load patient results from sessionStorage or result page
    loadPatientResults();
    
    // Display suggested prompts if first message
    if (conversationHistory.length === 0) {
        document.getElementById('suggestedPrompts').style.display = 'grid';
    }
    
    // Set focus on input
    document.getElementById('chatInput').focus();
});

/**
 * Load patient results from sessionStorage or localStorage
 */
function loadPatientResults() {
    // Try to get from sessionStorage first (most recent)
    let results = sessionStorage.getItem('patientResults');
    
    // If not found, try localStorage
    if (!results) {
        results = localStorage.getItem('patientResults');
    }
    
    if (results) {
        patientResults = JSON.parse(results);
        updatePatientInfoDisplay();
        console.log('Patient results loaded:', patientResults);
    } else {
        // Use default/mock data if no results found
        patientResults = {
            eGFR: 78,
            status: 'Normal Function',
            riskLevel: 'Low',
            confidence: 94,
            heartRate: 72,
            temperature: 36.8,
            dataQuality: 98
        };
        console.log('Using default patient results:', patientResults);
    }
}

/**
 * Update patient info display in chatbot header
 */
function updatePatientInfoDisplay() {
    if (patientResults) {
        document.getElementById('patientEGFR').textContent = `${patientResults.eGFR || '--'}`;
        document.getElementById('patientStatus').textContent = patientResults.status || '--';
        document.getElementById('patientRisk').textContent = patientResults.riskLevel || '--';
        document.getElementById('patientConfidence').textContent = `${patientResults.confidence || '--'}%`;
    }
}

/**
 * Send message to chatbot
 */
function sendMessage(customMessage = null) {
    const input = document.getElementById('chatInput');
    const message = customMessage || input.value.trim();
    
    if (!message) return;
    
    // Clear input if not custom message
    if (!customMessage) {
        input.value = '';
    }
    
    // Hide suggested prompts after first message
    document.getElementById('suggestedPrompts').style.display = 'none';
    
    // Add user message to chat
    addMessageToChat(message, 'user');
    
    // Add to conversation history
    conversationHistory.push({
        role: 'user',
        content: message
    });
    
    // Disable send button
    document.getElementById('sendBtn').disabled = true;
    isLoading = true;
    
    // Show typing indicator
    showTypingIndicator();
    
    // Send to backend API (request text + TTS)
    sendToAI(message);
}

/**
 * Add message to chat display
 */
function addMessageToChat(message, role) {
    const chatBody = document.getElementById('chatBody');
    
    // Remove "no messages" placeholder if exists
    const noMessages = chatBody.querySelector('.no-messages');
    if (noMessages) {
        noMessages.remove();
    }
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;
    
    const avatar = document.createElement('div');
    avatar.className = 'message-avatar';
    avatar.innerHTML = role === 'user' ? '<i class="fas fa-user"></i>' : '<i class="fas fa-robot"></i>';
    
    const content = document.createElement('div');
    content.className = 'message-content';
    content.innerHTML = sanitizeHTML(message);
    
    messageDiv.appendChild(avatar);
    messageDiv.appendChild(content);
    
    chatBody.appendChild(messageDiv);
    
    // Scroll to bottom
    chatBody.scrollTop = chatBody.scrollHeight;
}

/**
 * Show typing indicator
 */
function showTypingIndicator() {
    const chatBody = document.getElementById('chatBody');
    
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message bot';
    messageDiv.id = 'typingIndicator';
    
    const avatar = document.createElement('div');
    avatar.className = 'message-avatar';
    avatar.innerHTML = '<i class="fas fa-robot"></i>';
    
    const content = document.createElement('div');
    content.className = 'typing-indicator';
    content.innerHTML = '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
    
    messageDiv.appendChild(avatar);
    messageDiv.appendChild(content);
    
    chatBody.appendChild(messageDiv);
    
    // Scroll to bottom
    chatBody.scrollTop = chatBody.scrollHeight;
}

/**
 * Remove typing indicator
 */
function removeTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) {
        indicator.remove();
    }
}

/**
 * Send message to AI API
 */
async function sendToAI(message) {
    try {
        const response = await fetch(`${serverConfig.getAPIURL()}/api/chatbot-tts`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                message: message,
                patientResults: patientResults,
                conversationHistory: conversationHistory,
                sessionId: getSessionId()
            })
        });
        
        if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
        }
        
        const data = await response.json();
        
        // Remove typing indicator
        removeTypingIndicator();
        
        if (data.success && data.reply) {
            // Add bot response to chat
            addMessageToChat(data.reply, 'bot');

            // Add to conversation history
            conversationHistory.push({
                role: 'assistant',
                content: data.reply
            });

            // If audio was returned as base64, play it
            try {
                if (data.audio && data.audio.audioBase64) {
                    playAudioFromBase64(data.audio.audioBase64, data.audio.mime || 'audio/mpeg');
                } else if (data.audio && data.audio.useWebSpeech) {
                    // Use browser's Web Speech API
                    speakText(data.reply);
                } else if (data.audio && data.audio.mock) {
                    // Optionally inform user that audio is available when API key configured
                    console.log('[Audio] Mock response - real audio available with API key');
                }
            } catch (err) {
                console.warn('Audio playback failed:', err);
            }
        } else {
            addMessageToChat('Sorry, I encountered an error. Please try again.', 'bot');
        }
        
    } catch (error) {
        console.error('Error sending message to chatbot:', error);
        removeTypingIndicator();
        
        addMessageToChat(
            `<div class="error-message">
                <i class="fas fa-exclamation-circle"></i>
                Error connecting to chatbot. Please ensure the API is configured correctly.
            </div>`,
            'bot'
        );
    } finally {
        // Re-enable send button
        document.getElementById('sendBtn').disabled = false;
        isLoading = false;
        
        // Focus on input
        document.getElementById('chatInput').focus();
    }
}

/**
 * Handle Enter key in input
 */
function handleKeyPress(event) {
    if (event.key === 'Enter' && !isLoading) {
        sendMessage();
    }
}

/**
 * Clear chat history
 */
function clearChat() {
    if (confirm('Are you sure you want to clear the chat history?')) {
        document.getElementById('chatBody').innerHTML = `
            <div class="no-messages">
                <i class="fas fa-comments" style="font-size: 48px; color: #ddd; margin-bottom: 20px; display: block;"></i>
                <p>Chat cleared. Start a new conversation!</p>
            </div>
        `;
        conversationHistory = [];
        document.getElementById('suggestedPrompts').style.display = 'grid';
    }
}

/**
 * Go back to result page
 */
function goBackToResult() {
    // Confirm if there's conversation history
    if (conversationHistory.length > 0) {
        if (confirm('You have an ongoing chat. Are you sure you want to leave?')) {
            window.location.href = 'result.html';
        }
    } else {
        window.location.href = 'result.html';
    }
}

/**
 * Get unique session ID
 */
function getSessionId() {
    let sessionId = sessionStorage.getItem('chatbotSessionId');
    if (!sessionId) {
        sessionId = 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        sessionStorage.setItem('chatbotSessionId', sessionId);
    }
    return sessionId;
}

/**
 * Sanitize HTML to prevent XSS
 */
function sanitizeHTML(html) {
    // Create a temporary div to parse HTML
    const temp = document.createElement('div');
    temp.textContent = html;
    
    // Convert markdown-like formatting
    let sanitized = temp.innerHTML;
    
    // Bold: **text** -> <strong>text</strong>
    sanitized = sanitized.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    // Italic: *text* -> <em>text</em>
    sanitized = sanitized.replace(/\*(.*?)\*/g, '<em>$1</em>');
    
    // Newlines: \n -> <br>
    sanitized = sanitized.replace(/\n/g, '<br>');
    
    // Lists: - item -> <li>item</li>
    sanitized = sanitized.replace(/^- (.*?)$/gm, '<li>$1</li>');
    
    return sanitized;
}

/**
 * Play audio provided as base64 string or use Web Speech API
 */
function playAudioFromBase64(base64, mime) {
    try {
        const binary = atob(base64);
        const len = binary.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: mime });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.play().catch(err => console.warn('Playback error:', err));
    } catch (err) {
        console.warn('Could not play base64 audio:', err);
    }
}

/**
 * Use Web Speech API for text-to-speech fallback
 */
function speakText(text) {
    if ('speechSynthesis' in window) {
        // Cancel any ongoing speech
        window.speechSynthesis.cancel();
        
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        
        // Try to use a natural voice
        const voices = window.speechSynthesis.getVoices();
        if (voices.length > 0) {
            utterance.voice = voices.find(v => v.lang.startsWith('en')) || voices[0];
        }
        
        window.speechSynthesis.speak(utterance);
        console.log('[Web Speech API] Speaking:', text.substring(0, 50) + '...');
    } else {
        console.warn('Web Speech API not supported in this browser');
    }
}

/**
 * Export chat as PDF (optional)
 */
function exportChat() {
    let chatContent = 'Smart Kidney Monitoring - Chat History\n';
    chatContent += '======================================\n\n';
    
    conversationHistory.forEach(msg => {
        const role = msg.role === 'user' ? 'You' : 'Assistant';
        chatContent += `${role}:\n${msg.content}\n\n`;
    });
    
    const element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(chatContent));
    element.setAttribute('download', `chatbot_history_${new Date().toISOString().split('T')[0]}.txt`);
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
}

// Store patient results when coming from result page
function storePatientResults(results) {
    sessionStorage.setItem('patientResults', JSON.stringify(results));
    loadPatientResults();
}
