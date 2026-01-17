document.addEventListener('DOMContentLoaded', async () => {
    const apiKeyInput = document.getElementById('apiKey');
    const saveBtn = document.getElementById('saveBtn');
    const statusDiv = document.getElementById('status');
    const micText = document.getElementById('micText');
    const micIndicator = document.getElementById('micIndicator');

    // Load Settings
    const { apiKey } = await chrome.storage.local.get(['apiKey']);
    if (apiKey) apiKeyInput.value = apiKey;

    // Check if mic is active (via messaging content script? Or just persistent state)
    // Real-time status check is complex in popup as it closes. 
    // We'll just show static settings for now.

    saveBtn.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        chrome.storage.local.set({ apiKey: key }, () => {
            statusDiv.textContent = 'Settings Saved!';
            setTimeout(() => statusDiv.textContent = '', 2000);

            // Notify content script to update key if needed
            // chrome.tabs.sendMessage(...)
        });
    });
});
