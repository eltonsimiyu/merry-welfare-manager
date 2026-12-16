# Merry Welfare Manager

A local/offline app for managing combined welfare and merry-go records.

## What it Tracks

- Members and registration status
- Separate Welfare and Merry-go membership flags
- Welfare members are automatically treated as Merry-go members, but Merry-go members do not have to be Welfare members
- Editing member names, phone numbers, joined date, and group membership
- Welfare registration fees of KES 1,000
- Welfare monthly contributions of KES 500
- Loans, due dates, requested 10-day grace periods, principal paid, interest paid, and pending balances
- Loan interest at 20% of the exact principal amount, doubled after a requested grace period expires
- Defaulted and late-payment reporting for loans issued in the selected month
- Dedicated Welfare Detail page for member contribution deficits and loan repayment watch
- Merry-go payouts with reciprocal pending: if a member received from someone earlier, they are marked pending when that person's turn comes until they pay back that amount
- Merry-go payout order and required pending report based on what each receiver was previously given
- Monthly welfare and merry-go reports
- Excel-compatible exports and a full JSON backup
- Local username/password login
- Backend record storage in `data/records.json` when running with Node
- Phone-only record storage inside the Android app when built as an APK
- Installable web-app metadata for Android/Chrome

## How to Use

Start the backend:

```powershell
npm start
```

Then open:

```text
http://127.0.0.1:4173
```

The first time you open it, create your username and password. After that, the app will ask you to login before showing records.

Records are saved by the local backend in the `data` folder. Keep backups of that folder or use the JSON export button.

Start by creating members, then record welfare payments, loans, merry-go contributions, and payouts.

For testing with a different data folder:

```powershell
$env:PORT='4174'; $env:DATA_DIR='C:\temp\merry-welfare-test-data'; npm start
```

## Phone Use on the Same Wi-Fi

To access from a phone on the same Wi-Fi, start the server with:

```powershell
$env:HOST='0.0.0.0'; npm start
```

Then open `http://YOUR-COMPUTER-IP:4173` on the phone. Windows Firewall may ask you to allow Node.js network access.

## Install on Android as a Web App

The app is PWA-ready. To install it from Chrome:

1. Open the app URL in Chrome on Android.
2. Tap the three-dot menu.
3. Choose **Add to Home screen** or **Install app**.

Chrome only gives the full install experience on secure origins. `http://127.0.0.1:4173` works when the server is running on the phone itself, and HTTPS works when you host it online. Opening `http://YOUR-COMPUTER-IP:4173` from another phone may only create a browser shortcut unless you serve it through HTTPS.

## Build an Android APK

The app can now run without the Node backend. In an Android build it stores login and records directly on the phone, so Termux does not need to stay awake.

Install dependencies once:

```powershell
npm install
```

Prepare the Android project:

```powershell
npm run android:sync
```

Open it in Android Studio:

```powershell
npm run android:open
```

Then build a debug or release APK from Android Studio. If you want to build from PowerShell, install a JDK and Android SDK, set `JAVA_HOME`, then run:

```powershell
cd android
.\gradlew.bat assembleDebug
```

The debug APK will be under:

```text
android\app\build\outputs\apk\debug\
```

To move existing desktop records to the APK version, use **Export JSON** on the desktop app, then **Import JSON** inside the Android app.

## Phone Use Independently Offline Without Termux

Build the Android APK. The APK version does not use `server.js`, Node.js, or Termux. It stores login and records directly in the app storage on the phone.

Use this flow:

1. Run `npm run android:sync`.
2. Open Android Studio with `npm run android:open`.
3. Build the APK in Android Studio, or run `.\gradlew.bat assembleDebug` from the `android` folder after Java/Android SDK are installed.
4. Install the APK on the phone.
5. Create a login inside the app.
6. Use **Import JSON** if you want to bring in records exported from the desktop/backend version.

The phone has its own separate storage. It will not automatically sync with the computer. Use **Export JSON** and **Import JSON** when you want to move records between devices.

## Optional Android Use With Termux

Termux is still useful only if you want to run the Node backend on the phone and open the browser version at `http://127.0.0.1:4173`. For normal app-icon use, build and install the APK instead.

## If Port 4173 Is Already in Use

That means the app or another server is already running. You can open the existing app at:

```text
http://127.0.0.1:4173
```

Or start a second copy on another port:

```powershell
$env:PORT='4174'; npm start
```
