// VnExpress Blind Reader Content Script

// State
let isListening = false;
let recognition = null;
let synthesis = window.speechSynthesis;
let currentUtterance = null;
let apiKey = null;

// Reading State
let readingQueue = [];
let currentParagraphIndex = -1;
let isAutoReading = false;

// --- Initialization ---
async function init() {
    const settings = await chrome.storage.local.get(['apiKey']);
    apiKey = settings.apiKey;

    // Inject floating microphone button/indicator
    createUI();

    // Auto-start as requested
    // Small delay to allow page interactions or permission checks to settle
    console.log("Auto-starting listener...");
    setTimeout(() => {
        startListening();
    }, 500);
}

// --- UI ---
function createUI() {
    const btn = document.createElement('div');
    btn.id = 'blind-reader-mic';
    btn.innerHTML = '🎤';
    btn.setAttribute('role', 'button');
    btn.setAttribute('aria-label', 'Toggle Voice Assistant');
    btn.style.position = 'fixed';
    btn.style.bottom = '20px';
    btn.style.right = '20px';
    btn.style.width = '60px';
    btn.style.height = '60px';
    btn.style.borderRadius = '50%';
    btn.style.backgroundColor = '#333';
    btn.style.color = 'white';
    btn.style.display = 'flex';
    btn.style.justifyContent = 'center';
    btn.style.alignItems = 'center';
    btn.style.fontSize = '24px';
    btn.style.cursor = 'pointer';
    btn.style.zIndex = '999999';
    btn.style.boxShadow = '0 4px 10px rgba(0,0,0,0.3)';
    btn.style.transition = 'all 0.3s ease';

    btn.onclick = toggleListening;

    document.body.appendChild(btn);
}

function updateUIStatus(listening) {
    const btn = document.getElementById('blind-reader-mic');
    if (listening) {
        btn.style.backgroundColor = '#d50000'; // Recording Red
        btn.style.boxShadow = '0 0 15px rgba(213, 0, 0, 0.6)';
        btn.innerHTML = 'Listening...';
        btn.style.fontSize = '12px';
        btn.style.fontWeight = 'bold';
    } else {
        btn.style.backgroundColor = '#333';
        btn.style.boxShadow = '0 4px 10px rgba(0,0,0,0.3)';
        btn.innerHTML = '🎤';
        btn.style.fontSize = '24px';
    }
}

// --- Voice Recognition ---
function toggleListening() {
    if (isListening) {
        stopListening();
    } else {
        startListening();
    }
}

function startListening() {
    if (!('webkitSpeechRecognition' in window)) {
        alert("Trình duyệt của bạn không hỗ trợ nhận dạng giọng nói.");
        return;
    }

    // Prevent multiple instances or starting if already active
    if (isListening) return;

    try {
        if (!recognition) {
            recognition = new webkitSpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = false;
            recognition.lang = 'vi-VN';

            recognition.onstart = () => {
                console.log("Recognition started");
                isListening = true;
                updateUIStatus(true);
                // speak("Tôi đang nghe."); 
                playSound('on');
            };

            recognition.onerror = (event) => {
                if (event.error === 'not-allowed') {
                    console.error("Speech Error:", event.error);
                    alert("Vui lòng cho phép truy cập Microphone để sử dụng tính năng này!\n\nNhấn vào biểu tượng ổ khóa trên thanh địa chỉ để cấp quyền.");
                    stopListening();
                } else if (event.error === 'no-speech' || event.error === 'aborted') {
                    // Ignore benign errors
                } else {
                    console.warn("Speech Error:", event.error);
                    playSound('error');
                }
            };

            recognition.onend = () => {
                if (isListening) {
                    console.log('Restarting recognition...');
                    setTimeout(() => {
                        try {
                            if (isListening) recognition.start();
                        } catch (e) {
                            console.warn("Restart failed:", e);
                            isListening = false;
                            updateUIStatus(false);
                        }
                    }, 200);
                } else {
                    console.log("Recognition stopped manually.");
                    updateUIStatus(false);
                    playSound('off');
                }
            };

            recognition.onresult = handleCommand;
        }

        recognition.start();
    } catch (e) {
        console.error("Start failed (likely already started):", e);
    }
}

function stopListening() {
    isListening = false;
    if (recognition) recognition.stop();
    updateUIStatus(false);
    speak("Đã tắt nhận dạng giọng nói.");
    playSound('off');
}

// Simple sound synthesis for feedback
let audioCtx = null;

function playSound(type) {
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }

        // Try to resume if suspended (autoplay policy)
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().then(() => {
                generateTone(type);
            }).catch(e => {
                console.warn("Audio autoplay blocked (waiting for interaction):", e);
            });
        } else {
            generateTone(type);
        }
    } catch (e) {
        console.warn("AudioContext error:", e);
    }
}

function generateTone(type) {
    if (!audioCtx) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;

    if (type === 'on') {
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'off') {
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(440, now + 0.1);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
    }
}

// --- Navigation & Native Player Logic ---

const CATEGORY_MAP = {
    'thời sự': 'thoi-su',
    'thế giới': 'the-gioi',
    'kinh doanh': 'kinh-doanh',
    'bất động sản': 'bat-dong-san',
    'khoa học': 'khoa-hoc',
    'giải trí': 'giai-tri',
    'thể thao': 'the-thao',
    'pháp luật': 'phap-luat',
    'giáo dục': 'giao-duc',
    'sức khỏe': 'suc-khoe',
    'đời sống': 'doi-song',
    'du lịch': 'du-lich',
    'số hóa': 'so-hoa',
    'xe': 'oto-xe-may',
    'ý kiến': 'y-kien',
    'tâm sự': 'tam-su',
    'cười': 'cuoi'
};

function handleCommand(event) {
    const last = event.results.length - 1;
    const command = event.results[last][0].transcript.toLowerCase().trim();
    console.log("Command:", command);

    // --- Navigation Commands ---
    if (command.startsWith('tìm kiếm') || command.startsWith('tìm bài')) {
        const query = command.replace('tìm kiếm', '').replace('tìm bài', '').trim();
        if (query) {
            speak(`Đang tìm kiếm ${query}...`, () => {
                window.location.href = `https://vnexpress.net/tim-kiem?q=${encodeURIComponent(query)}`;
            });
        }
        return;
    }

    if (command.startsWith('vào mục') || command.startsWith('vào chủ đề') || command.startsWith('chuyển sang')) {
        const topic = command.replace('vào mục', '').replace('vào chủ đề', '').replace('chuyển sang', '').trim();
        if (CATEGORY_MAP[topic]) {
            speak(`Đang chuyển sang mục ${topic}...`, () => {
                window.location.href = `https://vnexpress.net/${CATEGORY_MAP[topic]}`;
            });
        } else {
            speak(`Không tìm thấy mục ${topic}.`);
        }
        return;
    }

    if (command.includes('trang chủ')) {
        speak("Về trang chủ...", () => {
            window.location.href = 'https://vnexpress.net';
        });
        return;
    }

    // --- Content Commands ---
    if (command.includes('đọc tiêu đề') || command.includes('tiêu đề')) {
        readTitle();
    } else if (command.includes('đọc nội dung') || command.includes('đọc bài') || command.includes('nghe bài')) {
        // PREFER NATIVE PLAYER
        toggleNativePlayer();
    } else if (command.includes('dừng lại') || command.includes('im lặng') || command.includes('tắt tiếng')) {
        stopSpeaking(); // Stops browser voice
        // Also try to stop native player? 
        // Native player usually has a pause button which is the same selector often.
        toggleNativePlayer(true); // force stop? Not easily doable without checking state.
        // Just toggle again might pause it.
    } else if (command.includes('mô tả ảnh') || command.includes('ảnh')) {
        describeImages();
    } else if (command.includes('kéo xuống')) {
        window.scrollBy({ top: 500, behavior: 'smooth' });
    } else if (command.includes('kéo lên')) {
        window.scrollBy({ top: -500, behavior: 'smooth' });
    }
}

function toggleNativePlayer(forceStop = false) {
    // VnExpress usually has a button for Text-to-Speech
    // Selectors vary: .vne_audio_start, .btn_audio, etc.
    // Let's try to find common ones.

    // Updated selector strategy for VnExpress
    // Often it's in the meta area: <a class="btn_audio ..."> or <div class="vnexpress-audio ...">

    // Try standard desktop article layout
    const btn = document.querySelector('.btn_audio') ||
        document.querySelector('.canvas__audio') ||
        document.querySelector('[title="Nghe báo"]');

    if (btn) {
        console.log("Found native audio button:", btn);
        speak("Đang bật chế độ đọc của báo...", () => {
            btn.click();
        });
    } else {
        console.warn("Native player not found, falling back to Agent voice.");
        speak("Không tìm thấy trình đọc của báo. Tôi sẽ đọc giúp bạn.");
        startReadingAll(); // Fallback to our reader
    }
}

// ... Keep existing Helper functions (speak, stopSpeaking, readTitle, startReadingAll fallback, describeImages) ...


// --- Text to Speech ---
function speak(text, onEndCallback = null) {
    // Only cancel if we are NOT in auto-reading mode transition?
    // Actually, synthesis.speak queues utterances if we don't cancel. 
    // But we want to ensure clean state. 
    // We already cancelled in stopSpeaking, or previous speak.
    if (synthesis.speaking) synthesis.cancel();

    if (!text) return;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'vi-VN';
    utterance.rate = 1.0;

    // Select Vietnamese voice if available
    const voices = synthesis.getVoices();
    const viVoice = voices.find(v => v.lang.includes('vi'));
    if (viVoice) utterance.voice = viVoice;

    if (onEndCallback) {
        utterance.onend = onEndCallback;
    }

    synthesis.speak(utterance);
}

function stopSpeaking() {
    isAutoReading = false; // Stop auto loop
    if (synthesis.speaking) synthesis.cancel();
    // Don't reset queue here, just stop voice.
}

// --- Scraper Logic ---
function readTitle() {
    const title = document.querySelector('h1.title-detail');
    if (title) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        speak("Tiêu đề: " + title.innerText);
    } else {
        speak("Không tìm thấy tiêu đề bài viết.");
    }
}

function startReadingAll() {
    isAutoReading = true;
    startReadingBody(true);
}

function startReadingBody(isAuto = false) {
    if (!isAuto) isAutoReading = false;

    // Collect all paragraphs
    readingQueue = [];
    currentParagraphIndex = -1;

    const description = document.querySelector('p.description');
    const body = document.querySelector('article.fck_detail');

    if (description) readingQueue.push(description.innerText);

    if (body) {
        // Extract paragraphs
        const paras = body.querySelectorAll('p.Normal');
        paras.forEach(p => {
            if (p.innerText.trim().length > 0) readingQueue.push(p.innerText);
        });
    } else {
        // Fallback
        const content = document.querySelector('.container .sidebar-1');
        if (content) readingQueue.push(content.innerText.substring(0, 500));
    }

    if (readingQueue.length > 0) {
        speak("Bắt đầu đọc nội dung. Có " + readingQueue.length + " đoạn.", () => {
            nextParagraph();
        });
    } else {
        speak("Không tìm thấy nội dung bài viết.");
    }
}

function nextParagraph() {
    if (currentParagraphIndex < readingQueue.length - 1) {
        currentParagraphIndex++;
        const text = readingQueue[currentParagraphIndex];

        // Auto scroll to paragraph? 
        // Need reference to element? 
        // For simplicity, just reading text now.

        speak(text, () => {
            // Auto continue? 
            // Better to wait for "Next" or have a mode for Continuous?
            // Let's Default to Continuous for "Reading"
            // Add small pause
            // setTimeout(nextParagraph, 1000); 
            // User asked for interaction. Let's make it auto-play but stoppable.
            if (isAutoReading) {
                nextParagraph();
            }
        });
    } else {
        speak("Đã hết nội dung bài viết.");
        isAutoReading = false;
    }
}

function previousParagraph() {
    if (currentParagraphIndex > 0) {
        currentParagraphIndex--;
        speak(readingQueue[currentParagraphIndex]);
    } else {
        speak("Đây là đoạn đầu tiên.");
    }
}

async function describeImages() {
    const images = document.querySelectorAll('article.fck_detail img');
    if (images.length === 0) {
        speak("Không tìm thấy hình ảnh nào trong bài.");
        return;
    }

    speak(`Tìm thấy ${images.length} hình ảnh. Đang phân tích hình ảnh đầu tiên...`);

    // Process first image for demo
    const img = images[0];
    img.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Visual highlight
    img.style.border = "5px solid #d50000";

    const imageUrl = img.src;

    // Get setting mostly fresh
    const stored = await chrome.storage.local.get(['apiKey']);
    const key = stored.apiKey;

    if (!key) {
        speak("Vui lòng nhập khóa API Gemini trong cài đặt để sử dụng tính năng này.");
        return;
    }

    chrome.runtime.sendMessage({
        action: 'describe_image',
        imageUrl: imageUrl,
        apiKey: key
    }, (response) => {
        if (response.success) {
            speak("Mô tả hình ảnh: " + response.description);
        } else {
            speak("Xin lỗi, không thể mô tả ảnh. Lỗi: " + response.error);
        }
    });
}

// Run
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
