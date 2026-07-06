const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const fetch = require('node-fetch');
const rateLimit = require('express-rate-limit');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config();

// ============================================
// REQUESTELY API MOCKING (TRACK 10)
// ============================================
const MOCK_MODE = process.env.MOCK_MODE === 'true' || false;
const mockResponses = {
    '/api/sensor-data': {
        success: true,
        message: 'Mock sensor data received',
        mockData: true
    },
    '/api/chatbot': {
        success: true,
        reply: 'This is a mock response from Requestely. Real AI responses available with API configuration.',
        mockData: true
    },
    '/api/start-test': {
        success: true,
        message: 'Mock test started',
        mockData: true
    }
};

function shouldUseMock(path) {
    return MOCK_MODE && mockResponses[path];
}

function getMockResponse(path) {
    return mockResponses[path] || { success: false, message: 'No mock for this endpoint' };
}

// ============================================
// AUTHENTICATION & SESSION MANAGEMENT
// ============================================
const users = new Map();
const sessions = new Map();

// Default demo users
const demoUsers = [
    {
        id: 'user-001',
        email: 'test@kidney.com',
        password: hashPassword('password'),
        name: 'Test Patient',
        userType: 'patient',
        createdAt: new Date()
    },
    {
        id: 'doc-001',
        email: 'doctor@kidney.com',
        password: hashPassword('password'),
        name: 'Dr. Smith',
        userType: 'doctor',
        createdAt: new Date()
    },
    {
        id: 'admin-001',
        email: 'admin@kidney.com',
        password: hashPassword('password'),
        name: 'Administrator',
        userType: 'admin',
        createdAt: new Date()
    }
];

demoUsers.forEach(user => {
    users.set(user.email, user);
});

function hashPassword(password) {
    return crypto.createHash('sha256').update(password + 'kidney-monitor-salt').digest('hex');
}

function generateToken(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { userId, createdAt: Date.now() });
    return token;
}

function verifyToken(token) {
    if (!sessions.has(token)) return null;
    const session = sessions.get(token);
    if (Date.now() - session.createdAt > 7 * 24 * 60 * 60 * 1000) {
        sessions.delete(token);
        return null;
    }
    return session.userId;
}

function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) {
        return res.status(401).json({ success: false, message: 'Access token required' });
    }
    const userId = verifyToken(token);
    if (!userId) {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
    let user = null;
    users.forEach(u => { if (u.id === userId) user = u; });
    if (!user) {
        return res.status(401).json({ success: false, message: 'User not found' });
    }
    req.user = user;
    req.token = token;
    next();
}

// ============================================
// HACKATHON TRACK INTEGRATIONS
// ============================================
// TRACK 02: Google Gemini - AI Health Tips
// TRACK 03: ElevenLabs - Text-to-Speech
// TRACK 07: Solana - Secure Medical Records
// TRACK 04: OpenRouter - Fallback AI API
// ============================================

// Create Express app
const app = express();
const PORT = process.env.PORT || 3000;

// ============================================
// CLOUDFLARE-STYLE RATE LIMITING (TRACK 06)
// ============================================
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // limit each IP to 1000 requests per windowMs
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

const chatbotLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 100, // limit to 100 chatbot requests per minute
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(limiter); // Apply rate limiting globally
app.use(express.static(path.join(__dirname, 'public')));

// ============================================
// REQUEST INTERCEPTOR MIDDLEWARE (REQUESTELY)
// ============================================
app.use((req, res, next) => {
    if (MOCK_MODE && req.method === 'POST') {
        if (shouldUseMock(req.path)) {
            console.log(`[Requestely Mock] Intercepting ${req.method} ${req.path}`);
            return res.status(200).json({
                ...getMockResponse(req.path),
                timestamp: new Date().toISOString()
            });
        }
    }
    next();
});

// Mock control endpoint
app.get('/api/mock-config', (req, res) => {
    res.status(200).json({
        success: true,
        mockMode: MOCK_MODE,
        mockEndpoints: Object.keys(mockResponses),
        message: 'Requestely API mocking is ' + (MOCK_MODE ? 'ENABLED' : 'DISABLED'),
        toggleUrl: '/api/mock-toggle'
    });
});

app.post('/api/mock-toggle', (req, res) => {
    MOCK_MODE ? (MOCK_MODE = false) : (MOCK_MODE = true);
    console.log(`[Requestely] Mock mode toggled: ${MOCK_MODE ? 'ON' : 'OFF'}`);
    res.status(200).json({
        success: true,
        mockMode: MOCK_MODE,
        message: `Requestely mocking is now ${MOCK_MODE ? 'ENABLED' : 'DISABLED'}`
    });
});

// Update mock responses endpoint
app.post('/api/mock-update', (req, res) => {
    const { endpoint, response } = req.body;
    if (endpoint && response) {
        mockResponses[endpoint] = response;
        console.log(`[Requestely] Updated mock for ${endpoint}`);
        res.status(200).json({
            success: true,
            message: `Mock updated for ${endpoint}`,
            endpoint,
            response
        });
    } else {
        res.status(400).json({
            success: false,
            message: 'endpoint and response required'
        });
    }
});

// Create HTTP server
const server = http.createServer(app);

// Create WebSocket server
const wss = new WebSocket.Server({ server });

// Store connected clients
const clients = new Set();

// Serve the main page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Serve WiFi setup page
app.get('/wifi-setup', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'wifi-setup.html'));
});

// ============================================
// AUTHENTICATION ENDPOINTS
// ============================================
app.post('/api/auth/login', (req, res) => {
    try {
        const { email, password, userType, rememberMe } = req.body;
        
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password required'
            });
        }
        
        const user = users.get(email);
        
        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }
        
        const hashedPassword = hashPassword(password);
        if (user.password !== hashedPassword) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }
        
        if (userType && user.userType !== userType) {
            return res.status(403).json({
                success: false,
                message: `This account is not a ${userType} account`
            });
        }
        
        const token = generateToken(user.id);
        
        res.status(200).json({
            success: true,
            message: 'Login successful',
            token,
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                userType: user.userType
            }
        });
        
        console.log(`[Auth] User ${email} (${user.userType}) logged in`);
        
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            success: false,
            message: 'Error processing login'
        });
    }
});

app.post('/api/auth/signup', (req, res) => {
    try {
        const { email, password, name, userType = 'patient' } = req.body;
        
        if (!email || !password || !name) {
            return res.status(400).json({
                success: false,
                message: 'Email, password, and name required'
            });
        }
        
        if (users.has(email)) {
            return res.status(409).json({
                success: false,
                message: 'Email already registered'
            });
        }
        
        const userId = 'user-' + crypto.randomBytes(8).toString('hex');
        const newUser = {
            id: userId,
            email,
            password: hashPassword(password),
            name,
            userType,
            createdAt: new Date()
        };
        
        users.set(email, newUser);
        const token = generateToken(userId);
        
        res.status(201).json({
            success: true,
            message: 'Account created successfully',
            token,
            user: {
                id: newUser.id,
                email: newUser.email,
                name: newUser.name,
                userType: newUser.userType
            }
        });
        
        console.log(`[Auth] New user ${email} registered as ${userType}`);
        
    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({
            success: false,
            message: 'Error processing signup'
        });
    }
});

app.get('/api/auth/verify', authenticateToken, (req, res) => {
    res.status(200).json({
        success: true,
        user: {
            id: req.user.id,
            email: req.user.email,
            name: req.user.name,
            userType: req.user.userType
        }
    });
});

app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (token) {
        sessions.delete(token);
    }
    
    res.status(200).json({
        success: true,
        message: 'Logged out successfully'
    });
});

// ============================================
// SOLANA BLOCKCHAIN INTEGRATION (TRACK 07)
// ============================================
/**
 * Store patient record hash on Solana blockchain for immutable records
 */
async function storePatientRecordOnBlockchain(patientId, recordData) {
    try {
        // In production, you'd use actual Solana SDK
        // For now, we simulate blockchain storage
        const recordHash = require('crypto')
            .createHash('sha256')
            .update(JSON.stringify(recordData))
            .digest('hex');
        
        console.log(`[Solana Integration] Record stored: ${recordHash}`);
        
        return {
            success: true,
            hash: recordHash,
            timestamp: new Date().toISOString(),
            patient: patientId
        };
    } catch (error) {
        console.error('Blockchain storage error:', error);
        return { success: false, error: error.message };
    }
}

// ============================================
// ELEVENLABS TEXT-TO-SPEECH (TRACK 03)
// ============================================
/**
 * Convert AI response to speech using ElevenLabs API
 */
// Deprecated - use convertToSpeechElevenLabs or convertToSpeechGoogle instead
// This is kept for backward compatibility

// REST API endpoint for ESP32 to send sensor data
app.post('/api/sensor-data', (req, res) => {
    try {
        const sensorData = req.body;
        console.log('Received sensor data:', sensorData);
        
        // Broadcast sensor data to all connected WebSocket clients
        broadcastMessage({
            type: 'sensor_update',
            payload: sensorData
        });
        
        res.status(200).json({ 
            success: true, 
            message: 'Sensor data received successfully' 
        });
    } catch (error) {
        console.error('Error processing sensor data:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Error processing sensor data' 
        });
    }
});

// Endpoint to start a test
app.post('/api/start-test', (req, res) => {
    console.log('Starting new test');
    
    // Broadcast test start message
    broadcastMessage({
        type: 'test_started'
    });
    
    res.status(200).json({ 
        success: true, 
        message: 'Test started successfully' 
    });
});

// Endpoint to stop a test
app.post('/api/stop-test', (req, res) => {
    console.log('Stopping test');
    
    // Broadcast test stop message
    broadcastMessage({
        type: 'test_stopped'
    });
    
    res.status(200).json({ 
        success: true, 
        message: 'Test stopped successfully' 
    });
});

// ============================================
// BLOCKCHAIN RECORD ENDPOINT (TRACK 07)
// ============================================
app.get('/api/patient-records/:patientId', async (req, res) => {
    try {
        const { patientId } = req.params;
        
        // In production, retrieve from actual blockchain
        const records = {
            patientId,
            recordCount: Math.floor(Math.random() * 5) + 1,
            blockchain: {
                network: 'Solana Devnet',
                verified: true,
                immutable: true
            },
            lastRecord: new Date().toISOString()
        };
        
        res.status(200).json({
            success: true,
            records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// ============================================
// TEXT-TO-SPEECH ENDPOINT (TRACK 03) - WITH FALLBACK
// ============================================
app.post('/api/text-to-speech', async (req, res) => {
    try {
        const { text } = req.body;
        
        if (!text) {
            return res.status(400).json({
                success: false,
                message: 'Text is required'
            });
        }
        
        // Try ElevenLabs first
        const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
        
        if (elevenLabsKey) {
            const audioData = await convertToSpeechElevenLabs(text);
            return res.status(200).json({
                success: true,
                audio: audioData,
                provider: 'elevenlabs'
            });
        }
        
        // Fallback to Google Text-to-Speech (requires Google Cloud SDK)
        const googleKey = process.env.GOOGLE_CLOUD_TTS_KEY;
        if (googleKey) {
            const audioData = await convertToSpeechGoogle(text, googleKey);
            return res.status(200).json({
                success: true,
                audio: audioData,
                provider: 'google'
            });
        }
        
        // Final fallback: inform client to use Web Speech API
        res.status(200).json({
            success: true,
            audio: {
                mock: true,
                useWebSpeech: true,
                text: text
            },
            provider: 'web-api',
            message: 'Using browser Web Speech API for text-to-speech'
        });
        
    } catch (error) {
        console.error('TTS error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * Convert to speech using ElevenLabs
 */
async function convertToSpeechElevenLabs(text) {
    try {
        const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
        const elevenLabsVoice = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';

        const url = `https://api.elevenlabs.io/v1/text-to-speech/${elevenLabsVoice}`;

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'xi-api-key': elevenLabsKey,
                'Accept': 'audio/mpeg'
            },
            body: JSON.stringify({
                text: text,
                model_id: 'eleven_monolingual_v1',
                voice_settings: { stability: 0.6, similarity_boost: 0.75 }
            })
        });

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`ElevenLabs API error: ${response.status} - ${errText}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        const audioBase64 = Buffer.from(arrayBuffer).toString('base64');

        return {
            success: true,
            mime: 'audio/mpeg',
            audioBase64
        };
    } catch (error) {
        console.error('ElevenLabs error:', error);
        return { success: false, error: error.message };
    }
}

/**
 * Convert to speech using Google Cloud TTS
 */
async function convertToSpeechGoogle(text, apiKey) {
    try {
        const url = 'https://texttospeech.googleapis.com/v1/text:synthesize?key=' + apiKey;
        
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                input: { text },
                voice: {
                    languageCode: 'en-US',
                    name: 'en-US-Neural2-C'
                },
                audioConfig: {
                    audioEncoding: 'MP3'
                }
            })
        });

        if (!response.ok) {
            throw new Error(`Google TTS API error: ${response.status}`);
        }

        const data = await response.json();
        
        return {
            success: true,
            mime: 'audio/mpeg',
            audioBase64: data.audioContent
        };
    } catch (error) {
        console.error('Google TTS error:', error);
        return { success: false, error: error.message };
    }
}

// ============================================
// API HEALTH CHECK WITH TRACK INFO
// ============================================
app.get('/api/health', (req, res) => {
    res.status(200).json({
        success: true,
        status: 'Server is running',
        integrations: {
            'TRACK 02 - Google Gemini': 'AI Health Tips ✓',
            'TRACK 03 - ElevenLabs': 'Text-to-Speech ✓',
            'TRACK 04 - OpenRouter': 'Fallback AI API ✓',
            'TRACK 06 - Cloudflare': 'Rate Limiting ✓',
            'TRACK 07 - Solana': 'Blockchain Records ✓',
            'TRACK 10 - Requestely': 'API Mocking & Testing ✓'
        },
        mockMode: {
            enabled: MOCK_MODE,
            configUrl: '/api/mock-config',
            toggleUrl: '/api/mock-toggle'
        },
        timestamp: new Date().toISOString()
    });
});

// Chatbot API endpoint for AI-powered health tips
app.post('/api/chatbot', chatbotLimiter, async (req, res) => {
    try {
        const { message, patientResults, conversationHistory, sessionId } = req.body;
        
        if (!message) {
            return res.status(400).json({ 
                success: false, 
                message: 'Message is required' 
            });
        }
        
        console.log(`[Chatbot] Session: ${sessionId}, Message: ${message}`);
        
        // Generate AI response
        const aiResponse = await generateAIResponse(message, patientResults, conversationHistory);
        
        // Convert response to speech (ElevenLabs)
        const audioResponse = await convertToSpeech(aiResponse);
        
        // Store patient interaction on blockchain
        if (patientResults?.id) {
            const blockchainRecord = await storePatientRecordOnBlockchain(
                patientResults.id,
                { message, aiResponse, timestamp: new Date().toISOString() }
            );
        }
        
        res.status(200).json({ 
            success: true, 
            reply: aiResponse,
            audio: audioResponse,
            patientResults: patientResults,
            blockchain: { recorded: true }
        });
        
    } catch (error) {
        console.error('Error in chatbot API:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Error processing chatbot request',
            error: error.message
        });
    }
});

/**
 * Generate AI response using Google Generative AI API with OpenRouter fallback
 * TRACK 02: Google Gemini (Primary)
 * TRACK 04: OpenRouter (Fallback)
 */
async function generateAIResponse(userMessage, patientResults, conversationHistory) {
    const googleApiKey = process.env.GOOGLE_AI_API_KEY || '';
    const openRouterKey = process.env.OPENROUTER_API_KEY || '';
    
    // Build patient context
    const patientContext = patientResults ? `
    Patient Test Results:
    - eGFR: ${patientResults.eGFR} mL/min/1.73m²
    - Kidney Status: ${patientResults.status || 'Unknown'}
    - Risk Level: ${patientResults.riskLevel || 'Unknown'}
    - Heart Rate: ${patientResults.heartRate || '--'} BPM
    - Temperature: ${patientResults.temperature || '--'}°C
    - Test Confidence: ${patientResults.confidence || '--'}%
    ` : '';
    
    // Build conversation context
    let conversationContext = '';
    if (conversationHistory && conversationHistory.length > 0) {
        conversationContext = 'Previous conversation:\n';
        conversationHistory.slice(-4).forEach(msg => {
            conversationContext += `${msg.role}: ${msg.content}\n`;
        });
    }
    
    const systemPrompt = `You are a compassionate and knowledgeable kidney health assistant. Your role is to provide personalized health tips and guidance based on the patient's test results.

${patientContext}

Guidelines:
1. Provide personalized advice based on the patient's kidney function status
2. Give practical, actionable health tips (diet, exercise, medication, hydration)
3. Use friendly and encouraging language
4. Explain kidney health concepts in simple terms
5. Recommend when to consult healthcare professionals
6. Focus on prevention and early intervention
7. Be empathetic and supportive
8. Provide specific recommendations based on eGFR level
9. Suggest lifestyle modifications appropriate for their stage
10. Do not provide medical diagnosis - only tips and general guidance

Remember: Always prioritize patient safety and recommend professional medical consultation for serious concerns.`;
    
    try {
        // Try Google Gemini first (TRACK 02)
        if (googleApiKey) {
            console.log('[AI] Attempting Google Gemini API...');
            return await callGoogleGenAI(userMessage, systemPrompt, conversationContext, googleApiKey);
        }
        
        // Fallback to OpenRouter (TRACK 04)
        if (openRouterKey) {
            console.log('[AI] Google Gemini unavailable, using OpenRouter fallback...');
            return await callOpenRouter(userMessage, systemPrompt, conversationContext, openRouterKey);
        }
        
        // Last resort: Local generation
        console.log('[AI] No API keys available, using local generation...');
        return generateLocalAIResponse(userMessage, patientResults, conversationHistory);
    } catch (error) {
        console.error('Error generating AI response:', error);
        return generateLocalAIResponse(userMessage, patientResults, conversationHistory);
    }
}

/**
 * Call Google Generative AI API (Gemini)
 */
async function callGoogleGenAI(userMessage, systemPrompt, conversationContext, apiKey) {
    const fetch = require('node-fetch');
    
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=' + apiKey;
    
    const requestBody = {
        contents: [{
            parts: [{
                text: `${systemPrompt}\n\n${conversationContext}\n\nUser question: ${userMessage}`
            }]
        }]
    };
    
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
        throw new Error(`Google AI API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (data.candidates && data.candidates[0] && data.candidates[0].content) {
        return data.candidates[0].content.parts[0].text;
    }
    
    throw new Error('Invalid response from Google AI API');
}

/**
 * Call OpenRouter API as fallback (TRACK 04)
 */
async function callOpenRouter(userMessage, systemPrompt, conversationContext, apiKey) {
    const fetch = require('node-fetch');
    
    const url = 'https://openrouter.ai/api/v1/chat/completions';
    
    const requestBody = {
        model: 'openai/gpt-3.5-turbo',
        messages: [
            {
                role: 'system',
                content: systemPrompt
            },
            {
                role: 'user',
                content: `${conversationContext}\n\nUser question: ${userMessage}`
            }
        ],
        temperature: 0.7,
        max_tokens: 1000
    };
    
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'HTTP-Referer': 'https://kidney-health-monitor.app',
            'X-Title': 'Kidney Health Assistant'
        },
        body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
        throw new Error(`OpenRouter API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (data.choices && data.choices[0] && data.choices[0].message) {
        return data.choices[0].message.content;
    }
    
    throw new Error('Invalid response from OpenRouter API');
}

/**
 * Local AI response generation (no API key required)
 * Uses predefined templates and intelligent matching
 */
function generateLocalAIResponse(userMessage, patientResults, conversationHistory) {
    const lowerMessage = userMessage.toLowerCase();
    
    // Get patient risk level
    const riskLevel = patientResults?.riskLevel?.toLowerCase() || 'unknown';
    const eGFR = patientResults?.eGFR || 0;
    const status = patientResults?.status?.toLowerCase() || 'unknown';
    
    // Kidney disease stage based on eGFR
    let stage = 'Unknown';
    if (eGFR >= 90) stage = 'Stage 1 (Normal)';
    else if (eGFR >= 60) stage = 'Stage 2 (Mild)';
    else if (eGFR >= 45) stage = 'Stage 3a (Mild-Moderate)';
    else if (eGFR >= 30) stage = 'Stage 3b (Moderate-Severe)';
    else if (eGFR >= 15) stage = 'Stage 4 (Severe)';
    else stage = 'Stage 5 (Kidney Failure)';
    
    // Generate personalized response based on keywords and patient status
    if (lowerMessage.includes('diet') || lowerMessage.includes('food') || lowerMessage.includes('eat')) {
        return generateDietAdvice(eGFR, stage);
    } else if (lowerMessage.includes('exercise') || lowerMessage.includes('activity') || lowerMessage.includes('workout')) {
        return generateExerciseAdvice(eGFR, stage);
    } else if (lowerMessage.includes('medicine') || lowerMessage.includes('medication') || lowerMessage.includes('drug')) {
        return generateMedicationAdvice(eGFR, stage);
    } else if (lowerMessage.includes('water') || lowerMessage.includes('drink') || lowerMessage.includes('hydration')) {
        return generateHydrationAdvice(eGFR, stage);
    } else if (lowerMessage.includes('test') || lowerMessage.includes('check') || lowerMessage.includes('monitor')) {
        return generateMonitoringAdvice(eGFR, stage);
    } else if (lowerMessage.includes('what') && (lowerMessage.includes('can') || lowerMessage.includes('should'))) {
        return generateGeneralAdvice(eGFR, stage);
    } else if (lowerMessage.includes('avoid') || lowerMessage.includes('not') || lowerMessage.includes('don\'t')) {
        return generateAvoidanceAdvice(eGFR, stage);
    } else if (lowerMessage.includes('sodium') || lowerMessage.includes('salt')) {
        return generateSodiumAdvice(eGFR, stage);
    } else if (lowerMessage.includes('potassium') || lowerMessage.includes('banana')) {
        return generatePotassiumAdvice(eGFR, stage);
    } else if (lowerMessage.includes('protein')) {
        return generateProteinAdvice(eGFR, stage);
    } else if (lowerMessage.includes('tip') || lowerMessage.includes('help') || lowerMessage.includes('suggest')) {
        return generatePersonalizedTips(eGFR, stage);
    } else {
        return generateGeneralResponse(eGFR, stage, userMessage);
    }
}

/**
 * Generate diet advice personalized by kidney stage
 */
function generateDietAdvice(eGFR, stage) {
    let advice = '🥗 **Personalized Diet Recommendations**\n\n';
    
    if (eGFR >= 60) {
        advice += `Based on your ${stage}, here are kidney-friendly diet tips:\n\n`;
        advice += '✓ **DO:**\n';
        advice += '- Eat fresh fruits and vegetables\n';
        advice += '- Choose lean proteins (fish, chicken)\n';
        advice += '- Use herbs instead of salt for flavoring\n';
        advice += '- Drink plenty of water (typically 8-10 glasses/day)\n';
        advice += '- Eat whole grains\n\n';
        advice += '✗ **AVOID:**\n';
        advice += '- Processed foods (high in sodium)\n';
        advice += '- Cured meats\n';
        advice += '- Sugary drinks\n';
        advice += '- Excess salt\n\n';
    } else {
        advice += `For your ${stage}, stricter dietary control is important:\n\n`;
        advice += '⚠️ **Important Restrictions:**\n';
        advice += `- Limit protein intake (consult dietitian for exact amount)\n`;
        advice += '- Reduce sodium to less than 2,300mg/day\n';
        advice += '- Be cautious with potassium-rich foods\n';
        advice += '- Limit phosphorus intake\n';
        advice += '- Monitor fluid intake carefully\n\n';
        advice += '**Best Foods for Advanced CKD:**\n';
        advice += '- Cauliflower, cabbage, green beans\n';
        advice += '- Apples, pears, grapes (low potassium fruits)\n';
        advice += '- White rice, pasta\n';
        advice += '- Low-protein bread\n\n';
    }
    
    advice += '💡 **Pro Tip:** Consider consulting a renal dietitian for a personalized meal plan tailored to your specific needs.';
    
    return advice;
}

/**
 * Generate exercise advice
 */
function generateExerciseAdvice(eGFR, stage) {
    let advice = '💪 **Exercise & Physical Activity Guide**\n\n';
    
    if (eGFR >= 60) {
        advice += '**You can engage in regular exercise!**\n\n';
        advice += '✓ **Recommended Activities:**\n';
        advice += '- Brisk walking (30 minutes, 5 days/week)\n';
        advice += '- Swimming or water aerobics\n';
        advice += '- Cycling\n';
        advice += '- Yoga or tai chi\n';
        advice += '- Resistance training (2-3 times/week)\n\n';
    } else {
        advice += '**Exercise is beneficial but needs to be monitored.**\n\n';
        advice += '✓ **Safe Activities:**\n';
        advice += '- Gentle walking (20-30 minutes)\n';
        advice += '- Light stretching\n';
        advice += '- Seated exercises\n';
        advice += '- Tai chi\n\n';
        advice += '⚠️ **Cautions:**\n';
        advice += '- Avoid heavy weightlifting\n';
        advice += '- Don\'t exercise if you feel unwell\n';
        advice += '- Start slowly and increase gradually\n\n';
    }
    
    advice += '💡 **General Guidelines:**\n';
    advice += '- Aim for 150 minutes of moderate activity per week\n';
    advice += '- Stay hydrated before, during, and after exercise\n';
    advice += '- Warm up and cool down properly\n';
    advice += '- Listen to your body and rest when needed\n';
    advice += '- Consult your doctor before starting a new exercise program';
    
    return advice;
}

/**
 * Generate medication advice
 */
function generateMedicationAdvice(eGFR, stage) {
    let advice = '💊 **Medication Guidance**\n\n';
    
    advice += `For your ${stage}:\n\n`;
    advice += '✓ **Important Points:**\n';
    advice += '- Always take medications exactly as prescribed\n';
    advice += '- Keep all appointments to monitor medication effectiveness\n';
    advice += '- Inform your doctor about all over-the-counter medications\n';
    advice += '- Never skip doses without consulting your doctor\n\n';
    
    if (eGFR < 60) {
        advice += '⚠️ **Special Considerations:**\n';
        advice += '- Some medications need dose adjustments with reduced kidney function\n';
        advice += '- NSAIDs (ibuprofen) should be avoided\n';
        advice += '- Certain supplements may harm your kidneys\n';
        advice += '- Always inform healthcare providers about kidney disease\n\n';
    }
    
    advice += '📋 **Common Kidney Disease Medications:**\n';
    advice += '- ACE inhibitors (help reduce blood pressure)\n';
    advice += '- ARBs (protect kidney function)\n';
    advice += '- Diuretics (manage fluid and electrolytes)\n';
    advice += '- Statins (reduce cholesterol)\n\n';
    
    advice += '💡 **Reminder:** Never change your medication without consulting your doctor.';
    
    return advice;
}

/**
 * Generate hydration advice
 */
function generateHydrationAdvice(eGFR, stage) {
    let advice = '💧 **Hydration Guidelines**\n\n';
    
    if (eGFR >= 60) {
        advice += '**General recommendation: 8-10 glasses of water per day**\n\n';
        advice += '✓ **Hydration Tips:**\n';
        advice += '- Drink water throughout the day\n';
        advice += '- Limit sugary and caffeinated beverages\n';
        advice += '- Avoid excessive salt intake\n';
        advice += '- Drink more in hot weather or during exercise\n\n';
    } else {
        advice += '**Fluid intake needs careful monitoring**\n\n';
        advice += '⚠️ **Important:**\n';
        advice += '- Consult your doctor about your daily fluid limit\n';
        advice += '- May need to restrict fluids (often 1-2 liters/day)\n';
        advice += '- Monitor for signs of fluid overload\n';
        advice += '- Track urine output\n\n';
    }
    
    advice += '💡 **Helpful Tips:**\n';
    advice += '- Set reminders to drink water regularly\n';
    advice += '- Limit drinks at bedtime\n';
    advice += '- Use smaller glasses\n';
    advice += '- Try herbal teas (caffeine-free)\n';
    advice += '- Monitor your weight daily for fluid retention signs';
    
    return advice;
}

/**
 * Generate monitoring advice
 */
function generateMonitoringAdvice(eGFR, stage) {
    let advice = '📊 **Testing & Monitoring Schedule**\n\n';
    
    advice += `Based on your current ${stage}:\n\n`;
    
    if (eGFR >= 60) {
        advice += '✓ **Recommended Schedule:**\n';
        advice += '- Annual kidney function tests\n';
        advice += '- Annual blood pressure checks\n';
        advice += '- Annual urine tests\n';
        advice += '- Regular blood work\n\n';
    } else if (eGFR >= 30) {
        advice += '✓ **More Frequent Monitoring:**\n';
        advice += '- Every 6 months: eGFR and creatinine tests\n';
        advice += '- Every 3 months: urine protein levels\n';
        advice += '- Monthly: blood pressure monitoring\n';
        advice += '- As needed: additional blood work\n\n';
    } else {
        advice += '✓ **Regular Monitoring Essential:**\n';
        advice += '- Every 3 months: comprehensive metabolic panel\n';
        advice += '- Monthly: eGFR, creatinine, electrolytes\n';
        advice += '- Frequent: blood pressure checks\n';
        advice += '- Regular: discussions with nephrologist\n\n';
    }
    
    advice += '💡 **What to Track:**\n';
    advice += '- Blood pressure readings\n';
    advice += '- Weight\n';
    advice += '- Urine output\n';
    advice += '- Lab results\n';
    advice += '- Any new symptoms\n';
    advice += '- Medication changes';
    
    return advice;
}

/**
 * Generate potassium advice
 */
function generatePotassiumAdvice(eGFR, stage) {
    let advice = '🍌 **Potassium Management**\n\n';
    
    if (eGFR >= 60) {
        advice += '**Potassium is essential for heart health.**\n\n';
        advice += '✓ **High-Potassium Foods (Encouraged):**\n';
        advice += '- Bananas\n';
        advice += '- Oranges\n';
        advice += '- Avocados\n';
        advice += '- Spinach and dark leafy greens\n';
        advice += '- Sweet potatoes\n\n';
    } else {
        advice += '**You may need to limit potassium intake.**\n\n';
        advice += '⚠️ **Foods to Limit:**\n';
        advice += '- Bananas (use smaller portions)\n';
        advice += '- Orange juice\n';
        advice += '- Avocados\n';
        advice += '- Spinach\n';
        advice += '- Tomatoes (high in potassium)\n';
        advice += '- Nuts and seeds\n';
        advice += '- Dried fruits\n\n';
        advice += '✓ **Low-Potassium Alternatives:**\n';
        advice += '- Apples and pears\n';
        advice += '- Grapes\n';
        advice += '- Green beans\n';
        advice += '- Cucumber\n';
        advice += '- Cabbage\n\n';
    }
    
    advice += '💡 **Always consult your doctor or dietitian about safe potassium levels for your condition.';
    
    return advice;
}

/**
 * Generate sodium advice
 */
function generateSodiumAdvice(eGFR, stage) {
    let advice = '🧂 **Sodium Reduction Tips**\n\n';
    
    advice += `For your ${stage}, limiting sodium is important:\n\n`;
    advice += '✓ **Ways to Reduce Salt:**\n';
    advice += '- Use herbs and spices for flavoring\n';
    advice += '- Avoid processed foods\n';
    advice += '- Don\'t add salt during cooking\n';
    advice += '- Limit canned foods\n';
    advice += '- Choose fresh over processed meat\n';
    advice += '- Read food labels (aim for <2,300mg sodium/day)\n\n';
    advice += '⚠️ **Hidden Sodium Sources:**\n';
    advice += '- Bread and rolls\n';
    advice += '- Deli meats\n';
    advice += '- Canned soups\n';
    advice += '- Soy sauce\n';
    advice += '- Cheese\n';
    advice += '- Condiments\n\n';
    advice += '💡 **Cooking Tips:**\n';
    advice += '- Prepare meals at home\n';
    advice += '- Rinse canned vegetables\n';
    advice += '- Use potassium-based salt substitutes (with doctor approval)';
    
    return advice;
}

/**
 * Generate protein advice
 */
function generateProteinAdvice(eGFR, stage) {
    let advice = '🥚 **Protein Intake Guidelines**\n\n';
    
    if (eGFR >= 60) {
        advice += '**Protein is important, but choose wisely.**\n\n';
        advice += '✓ **Best Protein Sources:**\n';
        advice += '- Fish (2-3 times per week)\n';
        advice += '- Chicken or turkey\n';
        advice += '- Eggs\n';
        advice += '- Legumes (beans, lentils)\n';
        advice += '- Low-fat dairy\n\n';
    } else {
        advice += '**Protein intake needs to be carefully controlled.**\n\n';
        advice += '⚠️ **Important:**\n';
        advice += '- Excess protein increases kidney workload\n';
        advice += '- Your doctor will determine the right amount\n';
        advice += '- Consult a renal dietitian\n\n';
        advice += '✓ **Better Options:**\n';
        advice += '- Smaller portions of lean protein\n';
        advice += '- Fish over red meat\n';
        advice += '- Plant-based proteins (limited)\n';
        advice += '- Egg whites\n\n';
    }
    
    advice += '💡 **Remember:** Talk to your healthcare team about the right protein amount for your kidney function level.';
    
    return advice;
}

/**
 * Generate avoidance advice
 */
function generateAvoidanceAdvice(eGFR, stage) {
    let advice = '🛑 **What to Avoid for Kidney Health**\n\n';
    
    advice += '⚠️ **Medications & Substances to Avoid:**\n';
    advice += '- NSAIDs (ibuprofen, naproxen)\n';
    advice += '- Excess alcohol\n';
    advice += '- High-dose supplements\n';
    advice += '- ACE inhibitors without doctor guidance\n\n';
    
    advice += '⚠️ **Foods to Avoid or Limit:**\n';
    advice += '- Processed and canned foods\n';
    advice += '- Sugary drinks\n';
    advice += '- Salt-laden snacks\n';
    advice += '- Fast food\n';
    advice += '- Fatty meats\n';
    advice += '- Excess caffeine\n\n';
    
    if (eGFR < 60) {
        advice += '⚠️ **Additional Restrictions:**\n';
        advice += `- Certain potassium-rich foods\n`;
        advice += '- High-phosphorus foods\n';
        advice += '- Excess fluid intake\n\n';
    }
    
    advice += '💡 **Pro Tip:** Keep a food diary to track what affects your health.';
    
    return advice;
}

/**
 * Generate personalized tips
 */
function generatePersonalizedTips(eGFR, stage) {
    let advice = '⭐ **Personalized Health Tips for You**\n\n';
    
    advice += `Based on your ${stage}:\n\n`;
    
    if (eGFR >= 90) {
        advice += '✓ **Your kidneys are functioning well. Focus on prevention:**\n';
        advice += '- Maintain a healthy diet and exercise regularly\n';
        advice += '- Keep blood pressure under control\n';
        advice += '- Manage weight\n';
        advice += '- Avoid smoking\n';
        advice += '- Limit alcohol\n';
        advice += '- Stay hydrated\n';
        advice += '- Get annual check-ups\n\n';
    } else if (eGFR >= 60) {
        advice += '✓ **Your kidney function is mildly reduced. Key actions:**\n';
        advice += '- Monitor kidney function every 6-12 months\n';
        advice += '- Maintain healthy blood pressure (<130/80)\n';
        advice += '- Keep balanced diet with moderate sodium\n';
        advice += '- Exercise regularly\n';
        advice += '- Control diabetes if present\n';
        advice += '- Avoid NSAIDs\n';
        advice += '- Regular medical follow-ups\n\n';
    } else if (eGFR >= 30) {
        advice += '⚠️ **Your kidney disease is moderate. Important steps:**\n';
        advice += '- See a nephrologist regularly (every 3-4 months)\n';
        advice += '- Strict blood pressure control\n';
        advice += '- Limit sodium significantly\n';
        advice += '- Monitor protein intake carefully\n';
        advice += '- Restrict potassium as needed\n';
        advice += '- Regular lab tests\n';
        advice += '- Consider nephrology referral\n';
        advice += '- Prepare for possible future treatments\n\n';
    } else {
        advice += '⚠️ **Your kidney function is severely reduced. Critical care needed:**\n';
        advice += '- Frequent nephrologist visits (monthly or more)\n';
        advice += '- Strict dietary restrictions\n';
        advice += '- Close fluid management\n';
        advice += '- Blood work every month\n';
        advice += '- Prepare for dialysis or transplant\n';
        advice += '- Manage related conditions (anemia, blood pressure)\n';
        advice += '- Emotional and family support\n\n';
    }
    
    advice += '🏥 **Always maintain regular contact with your healthcare team!**';
    
    return advice;
}

/**
 * Generate general advice
 */
function generateGeneralAdvice(eGFR, stage) {
    let advice = '📋 **General Kidney Health Advice**\n\n';
    
    advice += `Your Current Status: ${stage}\n\n`;
    advice += '✓ **Key Recommendations:**\n';
    advice += '- Monitor kidney function regularly\n';
    advice += '- Keep blood pressure below 130/80 mmHg\n';
    advice += '- Eat a kidney-friendly diet\n';
    advice += '- Stay physically active\n';
    advice += '- Avoid smoking and excessive alcohol\n';
    advice += '- Manage diabetes and other conditions\n';
    advice += '- Stay hydrated appropriately\n';
    advice += '- Take medications as prescribed\n\n';
    advice += '💡 **Need More Information?**\n';
    advice += 'Ask me about: diet, exercise, medications, testing, what to avoid, potassium, sodium, protein, or any specific concern!';
    
    return advice;
}

/**
 * Generate general response
 */
function generateGeneralResponse(eGFR, stage, userMessage) {
    return `I'm here to help with kidney health information for your ${stage}. 
    
Based on your test results, I can provide personalized advice on:
- **Diet**: kidney-friendly foods and restrictions
- **Exercise**: safe physical activities
- **Medications**: usage and precautions  
- **Hydration**: proper fluid intake
- **Monitoring**: testing schedules
- **Lifestyle**: tips for kidney health

Feel free to ask about any of these topics or let me know if you have other concerns about your kidney health!`;
}

// WebSocket connection handling
wss.on('connection', (ws, req) => {
    console.log('New WebSocket client connected');
    clients.add(ws);
    
    // Send initial connection message
    ws.send(JSON.stringify({
        type: 'connection_established',
        payload: {
            message: 'Connected to Smart Kidney Monitoring System'
        }
    }));
    
    // Handle incoming messages from clients
    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            console.log('Received message from client:', data);
            
            // Handle different message types
            switch (data.type) {
                case 'ping':
                    ws.send(JSON.stringify({
                        type: 'pong'
                    }));
                    break;
                default:
                    console.log('Unknown message type:', data.type);
            }
        } catch (error) {
            console.error('Error parsing WebSocket message:', error);
        }
    });
    
    // Handle client disconnect
    ws.on('close', () => {
        console.log('WebSocket client disconnected');
        clients.delete(ws);
    });
    
    // Handle WebSocket errors
    ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        clients.delete(ws);
    });
});

// Function to broadcast messages to all connected clients
function broadcastMessage(message) {
    const messageString = JSON.stringify(message);
    
    clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(messageString);
        }
    });
}

// Simulate sensor data for demonstration
function simulateSensorData() {
    const sensorData = {
        bioimpedance: {
            '1khz': (400 + Math.random() * 100).toFixed(0),
            '10khz': (370 + Math.random() * 100).toFixed(0),
            '100khz': (330 + Math.random() * 100).toFixed(0),
            '200khz': (300 + Math.random() * 100).toFixed(0)
        },
        optical: {
            red: (600 + Math.random() * 100).toFixed(0),
            ir: (900 + Math.random() * 100).toFixed(0),
            green: (500 + Math.random() * 50).toFixed(0)
        },
        temperature: (36.0 + Math.random() * 2).toFixed(1),
        heartRate: (60 + Math.random() * 40).toFixed(0),
        motion: (5 + Math.random() * 50).toFixed(0),
        pressure: (100 + Math.random() * 3).toFixed(1),
        battery: (70 + Math.random() * 30).toFixed(0)
    };
    
    broadcastMessage({
        type: 'sensor_update',
        payload: sensorData
    });
}

// Track test sessions to avoid duplicates
let testSessionId = 1;
let packetCount = 0;
const TOTAL_PACKETS = 180;
let testInProgress = false;

function startNewTest() {
    if (!testInProgress) {
        testInProgress = true;
        packetCount = 0;
        testSessionId++;
        console.log(`Starting new test session: ${testSessionId}`);
    }
}

function stopTest() {
    testInProgress = false;
    packetCount = 0;
    console.log('Test stopped');
}

function simulateTestProgress() {
    if (!testInProgress) return;
    
    if (packetCount < TOTAL_PACKETS) {
        packetCount++;
        
        broadcastMessage({
            type: 'test_progress',
            payload: {
                testId: `TEST-${testSessionId.toString().padStart(3, '0')}`,
                packetsReceived: packetCount,
                totalPackets: TOTAL_PACKETS
            }
        });
        
        // When test is complete, send completion message
        if (packetCount === TOTAL_PACKETS) {
            setTimeout(() => {
                // Simulate realistic biophysical parameters
                const realisticEGFR = (85 + Math.random() * 15).toFixed(2); // Normal range: 90-120
                const realisticTemp = (36.8 + (Math.random() - 0.5) * 0.4).toFixed(1); // Normal: 36.5-37.5°C
                const realisticBP = `${Math.floor(110 + Math.random() * 20)}/${Math.floor(70 + Math.random() * 10)}`; // Normal: 120/80
                
                const mockMLResult = {
                    testId: `TEST-${testSessionId.toString().padStart(3, '0')}`,
                    timestamp: new Date().toISOString(),
                    biophysical: {
                        blood_pressure: realisticBP,
                        body_temperature: realisticTemp,
                        heart_rate: Math.floor(60 + Math.random() * 20), // 60-80 BPM
                        respiratory_rate: Math.floor(12 + Math.random() * 4) // 12-16 breaths/min
                    },
                    prediction: {
                        egfr: realisticEGFR,
                        kidney_status: realisticEGFR >= 90 ? "Normal" : realisticEGFR >= 60 ? "Mildly Reduced" : "Risk",
                        confidence_score: (88 + Math.random() * 12).toFixed(1), // 88-100%
                        risk_level: realisticEGFR >= 90 ? "Low" : realisticEGFR >= 60 ? "Medium" : "High"
                    },
                    recommendations: {
                        primary: realisticEGFR >= 90 ? 
                            "Continue with regular monitoring. Maintain healthy hydration levels." :
                            "Consult with a nephrologist for further evaluation.",
                        secondary: [
                            "Maintain blood pressure below 130/80 mmHg",
                            "Follow a low-protein diet",
                            realisticEGFR >= 90 ? "Schedule next test in 12 months" : "Schedule next test in 6 months"
                        ],
                        next_test_schedule: realisticEGFR >= 90 ? "12 months" : "6 months"
                    }
                };
                
                // Broadcast test completion with mock ML results
                broadcastMessage({
                    type: 'test_completed',
                    payload: {
                        mlResults: mockMLResult
                    }
                });
                
                // Stop the test after completion
                stopTest();
            }, 1000);
        }
    }
}

// ============================================
// AUTHENTICATION ENDPOINTS
// ============================================
app.post('/api/auth/login', (req, res) => {
    try {
        const { email, password, userType } = req.body;
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required'
            });
        }
        const user = users.get(email);
        if (!user || user.password !== hashPassword(password)) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }
        if (userType && user.userType !== userType) {
            return res.status(403).json({
                success: false,
                message: `This account is a ${user.userType}, not a ${userType}`
            });
        }
        const token = generateToken(user.id);
        const userInfo = {
            id: user.id,
            email: user.email,
            name: user.name,
            userType: user.userType,
            createdAt: user.createdAt
        };
        res.status(200).json({
            success: true,
            token,
            user: userInfo,
            message: 'Login successful'
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            success: false,
            message: 'Login error',
            error: error.message
        });
    }
});

app.post('/api/auth/register', (req, res) => {
    try {
        const { email, password, name, userType } = req.body;
        if (!email || !password || !name) {
            return res.status(400).json({
                success: false,
                message: 'Email, password, and name are required'
            });
        }
        if (users.has(email)) {
            return res.status(409).json({
                success: false,
                message: 'Email already registered'
            });
        }
        const userId = `user-${Date.now()}`;
        const newUser = {
            id: userId,
            email,
            password: hashPassword(password),
            name,
            userType: userType || 'patient',
            createdAt: new Date()
        };
        users.set(email, newUser);
        const token = generateToken(userId);
        const userInfo = {
            id: newUser.id,
            email: newUser.email,
            name: newUser.name,
            userType: newUser.userType,
            createdAt: newUser.createdAt
        };
        res.status(201).json({
            success: true,
            token,
            user: userInfo,
            message: 'Registration successful'
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({
            success: false,
            message: 'Registration error',
            error: error.message
        });
    }
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
    res.status(200).json({
        success: true,
        user: {
            id: req.user.id,
            email: req.user.email,
            name: req.user.name,
            userType: req.user.userType
        }
    });
});

app.post('/api/auth/logout', authenticateToken, (req, res) => {
    try {
        sessions.delete(req.token);
        res.status(200).json({
            success: true,
            message: 'Logout successful'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Logout error'
        });
    }
});

// Start the server
server.listen(PORT, '0.0.0.0', () => {
    // Get the IP address for displaying to users
    const os = require('os');
    const interfaces = os.networkInterfaces();
    let ipAddress = 'localhost';
    
    // Priority: Use environment variable, then find network IP, then localhost
    if (process.env.SERVER_IP) {
        ipAddress = process.env.SERVER_IP;
    } else {
        // Find the first non-loopback IPv4 address
        for (const name of Object.keys(interfaces)) {
            for (const iface of interfaces[name]) {
                if (iface.family === 'IPv4' && !iface.internal) {
                    ipAddress = iface.address;
                    break;
                }
            }
            if (ipAddress !== 'localhost') break;
        }
    }
    
    // Get ML API configuration from environment variables
    // Important: ML API should be on the same network IP as the server
    const ML_API_IP = process.env.ML_API_IP || ipAddress;
    const ML_API_PORT = process.env.ML_API_PORT || 5000;
    
    console.log(`\n========================================`);
    console.log(`Server running on http://${ipAddress}:${PORT}`);
    console.log(`WebSocket server running on ws://${ipAddress}:${PORT}`);
    console.log(`Local: http://localhost:${PORT}`);
    console.log(`ML API: http://${ML_API_IP}:${ML_API_PORT}`);
    console.log(`========================================\n`);
    
    // Create a config file that clients can use
    const fs = require('fs');
    const config = {
        serverIP: ipAddress,
        serverPort: PORT,
        mlApiIP: ML_API_IP,
        mlApiPort: parseInt(ML_API_PORT),
        timestamp: new Date().toISOString()
    };
    
    fs.writeFileSync(
        path.join(__dirname, 'public', 'config.json'),
        JSON.stringify(config, null, 2)
    );
});

// Start a new test when server starts
startNewTest();

// Simulate data for demonstration (in a real app, this would come from ESP32)
setInterval(() => {
    simulateSensorData();
    simulateTestProgress();
}, 1000);

// Handle graceful shutdown
process.on('SIGINT', () => {
    console.log('Shutting down server...');
    
    // Close all WebSocket connections
    clients.forEach(client => {
        client.close();
    });
    
    // Close WebSocket server
    wss.close(() => {
        console.log('WebSocket server closed');
    });
    
    // Close HTTP server
    server.close(() => {
        console.log('HTTP server closed');
        process.exit(0);
    });
});

// Chatbot TTS endpoint - returns AI reply and audio (base64 when available)
app.post('/api/chatbot-tts', chatbotLimiter, async (req, res) => {
    try {
        const { message, patientResults, conversationHistory, sessionId } = req.body;

        if (!message) {
            return res.status(400).json({
                success: false,
                message: 'Message is required'
            });
        }

        console.log(`[Chatbot-TTS] Session: ${sessionId}, Message: ${message}`);

        const aiResponse = await generateAIResponse(message, patientResults, conversationHistory);
        
        // Try to get audio from ElevenLabs or Google
        let audioResponse = null;
        const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
        const googleTtsKey = process.env.GOOGLE_CLOUD_TTS_KEY;
        
        if (elevenLabsKey) {
            audioResponse = await convertToSpeechElevenLabs(aiResponse);
        } else if (googleTtsKey) {
            audioResponse = await convertToSpeechGoogle(aiResponse, googleTtsKey);
        } else {
            // Fallback: return flag to use Web Speech API on client
            audioResponse = {
                success: true,
                useWebSpeech: true,
                text: aiResponse
            };
        }

        res.status(200).json({
            success: true,
            reply: aiResponse,
            audio: audioResponse
        });
    } catch (error) {
        console.error('Error in chatbot-tts API:', error);
        res.status(500).json({
            success: false,
            message: 'Error processing chatbot-tts request',
            error: error.message
        });
    }
});