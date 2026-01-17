// Background Service Worker
// Handles Gemini API calls for image description

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'describe_image') {
        handleImageDescription(request.imageUrl, request.apiKey)
            .then(description => sendResponse({ success: true, description }))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true; // Keep channel open for async response
    }
});

async function handleImageDescription(imageUrl, apiKey) {
    if (!apiKey) throw new Error("API Key missing");

    // Fetch image and convert to base64 if it's a URL
    // For simplicity, we might assume content script sends base64 or we fetch here if permissions allow.
    // If it's a public URL, we can pass it to Gemini if the model supports it, but usually standard Gemini API 
    // prefers Base64 inline data for images in `generateContent`.

    // Let's assume the content script helps us by sending the URL, and we fetch it here.
    // Since we have host permissions for vnexpress, we can fetch images.

    try {
        const imageResp = await fetch(imageUrl);
        const blob = await imageResp.blob();
        const base64 = await blobToBase64(blob);

        const cleanBase64 = base64.split(',')[1]; 

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

        const payload = {
            contents: [{
                parts: [
                    { text: "Describe this image in Vietnamese for a visually impaired person. Keep it concise but descriptive." },
                    { inline_data: { mime_type: blob.type, data: cleanBase64 } }
                ]
            }]
        };

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        return data.candidates[0].content.parts[0].text;

    } catch (e) {
        console.error("AI Error:", e);
        throw e;
    }
}

function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}
