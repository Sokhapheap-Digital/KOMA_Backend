import { Router, Request, Response } from 'express';

const router = Router();

// This page is self-contained with an inline script and onclick handlers, which helmet's
// default policy (script-src 'self'; script-src-attr 'none') blocks.
const DASHBOARD_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "script-src-attr 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

router.get('/', (_req: Request, res: Response): void => {
  res.setHeader('Content-Security-Policy', DASHBOARD_CSP);
  res.status(200).send(`
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KOMA - Visual Test Playground & Dashboard</title>
  <style>
    :root {
      --primary: #10b981;
      --primary-dark: #059669;
      --accent: #3b82f6;
      --danger: #ef4444;
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --text: #1e293b;
      --text-muted: #64748b;
      --border: #e2e8f0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    body { background: var(--bg); color: var(--text); padding: 24px; }
    .container { max-width: 1100px; margin: 0 auto; }
    header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 2px solid var(--border); }
    header h1 { font-size: 24px; color: var(--primary-dark); display: flex; align-items: center; gap: 8px; }
    .badge { padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; text-transform: uppercase; }
    .badge-online { background: #dcfce7; color: #15803d; }
    .badge-offline { background: #fee2e2; color: #b91c1c; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; }
    .card { background: var(--card-bg); border-radius: 12px; padding: 20px; border: 1px solid var(--border); box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .card h2 { font-size: 17px; margin-bottom: 14px; color: #0f172a; display: flex; align-items: center; justify-content: space-between; }
    label { display: block; font-size: 13px; font-weight: 600; color: var(--text-muted); margin-bottom: 6px; margin-top: 10px; }
    input, select, textarea { width: 100%; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px; background: #fff; }
    input:focus, select:focus, textarea:focus { outline: none; border-color: var(--primary); ring: 2px solid #a7f3d0; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; border: none; transition: background 0.2s; margin-top: 14px; }
    .btn-primary { background: var(--primary); color: white; }
    .btn-primary:hover { background: var(--primary-dark); }
    .btn-accent { background: var(--accent); color: white; }
    .btn-accent:hover { background: #2563eb; }
    .btn-outline { background: transparent; border: 1px solid var(--border); color: var(--text); }
    .btn-outline:hover { background: #f1f5f9; }
    .status-box { padding: 12px; border-radius: 8px; font-size: 13px; background: #f1f5f9; margin-top: 10px; overflow-wrap: anywhere; }
    pre { background: #0f172a; color: #38bdf8; padding: 12px; border-radius: 8px; font-size: 12px; overflow-x: auto; max-height: 240px; margin-top: 12px; }
    .telegram-preview { background: #e0f2fe; border: 1px solid #7dd3fc; border-radius: 12px; padding: 16px; margin-top: 12px; }
    .telegram-btn { display: inline-block; background: #0284c7; color: white; padding: 8px 16px; border-radius: 6px; font-size: 13px; text-decoration: none; font-weight: 600; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>🍼 KOMA Visual Test Playground</h1>
        <p style="font-size: 13px; color: var(--text-muted); margin-top: 4px;">Interactive GUI to test Child Profiles, Flexible Age, Custom Vaccines, Telegram Handshake &amp; Reminders</p>
      </div>
      <div id="connBadge" class="badge badge-offline">Checking Auth...</div>
    </header>

    <div class="grid">
      <!-- 1. Authentication Card -->
      <div class="card">
        <h2>1. 🔐 Parent Authentication</h2>
        <p style="font-size: 13px; color: var(--text-muted);">Quick-generate an access token without needing the Telegram Login Widget setup yet.</p>
        <button class="btn btn-primary" onclick="loginDemo(false)">🚀 Quick Demo Login (Default)</button>
        <div style="margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--border);">
          <label>Or Log In As Your Own Telegram ID:</label>
          <input type="number" id="customTelegramId" placeholder="e.g. 123456789">
          <label>Telegram Username (optional):</label>
          <input type="text" id="customTelegramUsername" placeholder="e.g. myusername">
          <button class="btn btn-accent" style="margin-top: 8px;" onclick="loginDemo(true)">🔑 Generate Token For My Telegram ID</button>
        </div>
        <label style="margin-top: 12px;">Active Access Token (Bearer):</label>
        <input type="text" id="jwtToken" placeholder="eyJhbGciOiJIUzI1Ni..." onchange="saveToken()">
        <div id="authStatus" class="status-box">Not logged in</div>
      </div>

      <!-- 2. Telegram Bot Handshake Status -->
      <div class="card">
        <h2>2. 🤖 Telegram Bot Handshake</h2>
        <p style="font-size: 13px; color: var(--text-muted);">Verifies if the parent has contacted the Telegram Bot and enabled push messages.</p>
        <button class="btn btn-outline" onclick="checkConnectivity()">🔄 Refresh Connectivity Status</button>
        <div id="connResult" class="status-box">Status not checked yet.</div>
        <div style="font-size: 12px; color: var(--text-muted); margin-top: 10px;">
          💡 <b>Tip:</b> If not connected, open Telegram, search for your bot, and send <code>/start</code>.
        </div>
      </div>

      <!-- 3. Add Child with Flexible Age & Custom Vaccine -->
      <div class="card">
        <h2>3. 👶 Add Child &amp; Vaccines</h2>
        <label>Child Name:</label>
        <input type="text" id="childName" value="Dara Chan">
        
        <label>Child Age (Flexible Input):</label>
        <input type="text" id="childAgeInput" placeholder="e.g. 45 days, 3 months, or 1 year" value="60 days">
        
        <label>Add Custom Vaccine (Optional):</label>
        <input type="text" id="customVaccineName" placeholder="e.g. Japanese Encephalitis Boost" value="Custom Rotavirus Booster">
        
        <label>Custom Vaccine Due Date (YYYY-MM-DD):</label>
        <input type="date" id="customVaccineDueDate">
        
        <button class="btn btn-primary" onclick="createChild()">➕ Register Child</button>
        <div id="childResult" class="status-box">Ready to add child.</div>
      </div>

      <!-- 4. Developer Test Reminder (On Demand) -->
      <div class="card">
        <h2>4. ⚡ Developer Send Reminder</h2>
        <p style="font-size: 13px; color: var(--text-muted);">Dispatches a test reminder directly with an interactive "Mark as Seen" Read button.</p>
        
        <label>Telegram ID (numeric chat/user ID):</label>
        <input type="number" id="devTelegramId" value="827364512">
        
        <label>Child Name:</label>
        <input type="text" id="devChildName" value="Dara Chan">
        
        <label>Vaccine Name:</label>
        <input type="text" id="devVaccineName" value="Pentavalent 1 (DTP-HepB-Hib)">
        
        <label>Days Remaining (Cadence: 7 down to 0):</label>
        <select id="devDaysRemaining">
          <option value="7">7 Days Remaining (Early Reminder)</option>
          <option value="5">5 Days Remaining</option>
          <option value="3">3 Days Remaining</option>
          <option value="1">1 Day Remaining (Urgent Alert)</option>
          <option value="0" selected>0 Days Remaining (DUE TODAY!)</option>
        </select>
        
        <label>Due Date (YYYY-MM-DD):</label>
        <input type="date" id="devDueDate">
        
        <button class="btn btn-accent" onclick="sendDevReminder()">📤 Dispatch Developer Reminder</button>
        <div id="devResult" class="status-box">No test dispatched.</div>
      </div>

      <!-- 5. Trigger Daily Cron Cadence (7 -> 0 days) -->
      <div class="card">
        <h2>5. ⏰ Daily Reminder Cron Worker</h2>
        <p style="font-size: 13px; color: var(--text-muted);">Simulates the 24/7 automated scheduler. Finds all vaccines with 7 to 0 days remaining and pushes Telegram reminders.</p>
        
        <button class="btn btn-accent" onclick="triggerCron()">▶️ Execute Reminder Cron Now</button>
        
        <label>Upcoming Reminders for Parent:</label>
        <button class="btn btn-outline" style="margin-top: 4px;" onclick="fetchDueReminders()">📋 View Upcoming Due Vaccines</button>
        <div id="cronResult" class="status-box">No cron executed.</div>
      </div>

      <!-- 6. Read / Seen Function Verification -->
      <div class="card">
        <h2>6. 👁️ Test "Read / Seen" Function</h2>
        <p style="font-size: 13px; color: var(--text-muted);">Simulates what happens when a parent taps the inline button or browser fallback link.</p>
        
        <label>Reminder ID:</label>
        <input type="text" id="testReminderId" placeholder="e.g. rem-12345 or reminder UUID">
        
        <button class="btn btn-primary" onclick="markReminderRead()">✅ Mark as Seen (API)</button>
        <button class="btn btn-outline" onclick="openReadHtml()">🌐 Open Responsive Webpage Confirmation</button>
        
        <div id="readResult" class="status-box">Ready to acknowledge.</div>
      </div>
    </div>

    <!-- Live Console Output -->
    <div style="margin-top: 24px;">
      <h3 style="font-size: 15px; margin-bottom: 8px;">📡 Live API Response Inspector</h3>
      <pre id="apiConsole">// Responses from backend will appear here in real time...</pre>
    </div>
  </div>

  <script>
    let token = localStorage.getItem('koma_token') || '';
    if (token) {
      document.getElementById('jwtToken').value = token;
      updateAuthUI(true, 'Token restored from localStorage');
    }

    // Set default due dates (local calendar dates, not UTC)
    function localISO(d) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    const today = new Date();
    const todayStr = localISO(today);
    const sevenDaysLater = localISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7));
    document.getElementById('customVaccineDueDate').value = sevenDaysLater;
    document.getElementById('devDueDate').value = todayStr;

    function logResponse(title, data) {
      const consoleEl = document.getElementById('apiConsole');
      consoleEl.textContent = '// ' + title + ' (' + new Date().toLocaleTimeString() + ')\\n' + JSON.stringify(data, null, 2);
    }

    function saveToken() {
      token = document.getElementById('jwtToken').value.trim();
      localStorage.setItem('koma_token', token);
      updateAuthUI(Boolean(token), token ? 'Token updated manually' : 'Logged out');
    }

    function updateAuthUI(isAuth, msg) {
      const badge = document.getElementById('connBadge');
      const status = document.getElementById('authStatus');
      if (isAuth) {
        badge.className = 'badge badge-online';
        badge.textContent = 'Authenticated';
        status.innerHTML = '<span style="color: #15803d; font-weight:600;">✓ Ready</span> - ' + msg;
      } else {
        badge.className = 'badge badge-offline';
        badge.textContent = 'Unauthenticated';
        status.innerHTML = '<span style="color: #b91c1c; font-weight:600;">✗ Logged out</span>';
      }
    }

    async function loginDemo(isCustom = false) {
      try {
        const body = {};
        if (isCustom) {
          const tid = document.getElementById('customTelegramId').value.trim();
          const tuser = document.getElementById('customTelegramUsername').value.trim();
          if (!tid) return alert('Please enter your numeric Telegram ID first!');
          body.telegramId = parseInt(tid, 10);
          if (tuser) body.telegramUsername = tuser;
        }

        const res = await fetch('/api/v1/auth/demo-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        logResponse('POST /api/v1/auth/demo-login', data);
        if (data.accessToken) {
          token = data.accessToken;
          localStorage.setItem('koma_token', token);
          document.getElementById('jwtToken').value = token;
          updateAuthUI(true, 'Logged in as ' + data.parent.name + ' (ID: ' + data.parent.telegramId + ')');
          if (data.parent.telegramId) {
            document.getElementById('devTelegramId').value = data.parent.telegramId;
          }
          checkConnectivity();
        } else {
          alert('Login error: ' + (data.error || 'Check server demo mode'));
        }
      } catch (err) {
        alert('Network error during login: ' + err.message);
      }
    }

    async function checkConnectivity() {
      if (!token) return alert('Please log in first!');
      try {
        const res = await fetch('/api/v1/reminders/connectivity', {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        logResponse('GET /api/v1/reminders/connectivity', data);
        const el = document.getElementById('connResult');
        if (data.botConnected) {
          el.innerHTML = '<b style="color: #15803d;">✅ Connected to Telegram Bot!</b><br>Chat ID: ' + data.telegramChatId + '<br>Connected at: ' + (data.botConnectedAt || 'N/A');
        } else {
          el.innerHTML = '<b style="color: #b91c1c;">⚠️ Not Connected Yet</b><br>Telegram username: @' + (data.telegramUsername || 'unknown') + '<br>Parent must send a message to the bot first.';
        }
      } catch (err) {
        document.getElementById('connResult').textContent = 'Error: ' + err.message;
      }
    }

    async function createChild() {
      if (!token) return alert('Please log in first!');
      const name = document.getElementById('childName').value.trim();
      const ageInput = document.getElementById('childAgeInput').value.trim();
      const customName = document.getElementById('customVaccineName').value.trim();
      const customDate = document.getElementById('customVaccineDueDate').value;

      const body = {
        name,
        ageText: ageInput,
        gender: 'female',
        birthLocation: 'Dashboard Test Hospital',
        customVaccines: customName && customDate ? [{ nameEn: customName, dueDate: customDate }] : []
      };

      try {
        const res = await fetch('/api/v1/children', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        logResponse('POST /api/v1/children', data);
        const el = document.getElementById('childResult');
        if (res.ok && data.id) {
          el.innerHTML = '<b style="color: #15803d;">✅ Child Created!</b><br>ID: ' + data.id + '<br>Calculated Age: <b>' + data.ageDays + ' days</b><br>Vaccines attached: ' + (data.vaccines ? data.vaccines.length : 0);
          document.getElementById('devChildName').value = data.name;
        } else {
          el.innerHTML = '<b style="color: #b91c1c;">Error:</b> ' + (data.error || 'Failed to create child');
        }
      } catch (err) {
        document.getElementById('childResult').textContent = 'Error: ' + err.message;
      }
    }

    async function sendDevReminder() {
      if (!token) return alert('Please log in first!');
      const telegramId = parseInt(document.getElementById('devTelegramId').value, 10);
      const childName = document.getElementById('devChildName').value;
      const vaccineName = document.getElementById('devVaccineName').value;
      const daysRemaining = parseInt(document.getElementById('devDaysRemaining').value, 10);
      const dueDate = document.getElementById('devDueDate').value;

      const body = {
        telegramId,
        childName,
        vaccineName,
        daysRemaining,
        dueDate
      };

      try {
        const res = await fetch('/api/v1/reminders/developer-send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        logResponse('POST /api/v1/reminders/developer-send', data);
        const el = document.getElementById('devResult');
        if (data.success) {
          const remId = data.result.reminderId || 'dev-sample';
          document.getElementById('testReminderId').value = remId;
          el.innerHTML = '<b style="color: #15803d;">✅ Reminder Dispatched!</b><br>Reminder ID: ' + remId + '<br>Check Telegram chat or server logs.';
        } else {
          el.innerHTML = '<b style="color: #b91c1c;">Failed:</b> ' + data.message;
        }
      } catch (err) {
        document.getElementById('devResult').textContent = 'Error: ' + err.message;
      }
    }

    async function triggerCron() {
      if (!token) return alert('Please log in first!');
      try {
        const res = await fetch('/api/v1/reminders/trigger-cron', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        logResponse('POST /api/v1/reminders/trigger-cron', data);
        const el = document.getElementById('cronResult');
        el.innerHTML = '<b style="color: #15803d;">✅ Cron Execution Completed!</b><br>Processed: ' + (data.result ? JSON.stringify(data.result) : 'Done');
      } catch (err) {
        document.getElementById('cronResult').textContent = 'Error: ' + err.message;
      }
    }

    async function fetchDueReminders() {
      if (!token) return alert('Please log in first!');
      try {
        const res = await fetch('/api/v1/reminders/due', {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        logResponse('GET /api/v1/reminders/due', data);
        const el = document.getElementById('cronResult');
        if (data.dueReminders && data.dueReminders.length > 0) {
          let list = '<b>Upcoming Vaccines (7 to 0 Days):</b><ul style="margin-left: 18px; margin-top: 6px;">';
          data.dueReminders.forEach(r => {
            list += '<li>' + r.childName + ' - ' + r.vaccineNameEn + ' (' + r.remainingTimeTillVaccinationDueDate + ' days left)</li>';
          });
          list += '</ul>';
          el.innerHTML = list;
        } else {
          el.innerHTML = 'No vaccines currently in the 7-0 days window. Add a child with a due date within 7 days!';
        }
      } catch (err) {
        document.getElementById('cronResult').textContent = 'Error: ' + err.message;
      }
    }

    async function markReminderRead() {
      const remId = document.getElementById('testReminderId').value.trim();
      if (!remId) return alert('Please enter or select a Reminder ID');
      try {
        const res = await fetch('/api/v1/reminders/' + remId + '/read', {
          method: 'PUT',
          headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        logResponse('PUT /api/v1/reminders/' + remId + '/read', data);
        document.getElementById('readResult').innerHTML = '<b style="color: #15803d;">✅ Acknowledged in Database!</b><br>Status: Marked as seen.';
      } catch (err) {
        document.getElementById('readResult').textContent = 'Error: ' + err.message;
      }
    }

    function openReadHtml() {
      const remId = document.getElementById('testReminderId').value.trim() || 'sample-demo-reminder';
      window.open('/api/v1/reminders/' + remId + '/read', '_blank');
    }
  </script>
</body>
</html>
  `);
});

export default router;

