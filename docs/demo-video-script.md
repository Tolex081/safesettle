# SafeSettle demo video: test and recording script

The goal is one demo video of **3 minutes or less** (a hackathon rule), made from real screen recordings of the live app. You record the screen without talking. Claude then writes and times the voiceover in your cloned voice and builds the final video with titles, captions and zooms.

Live app: https://safesettle-chi.vercel.app

---

## Part 1: Prepare (about 30 minutes, the day before)

### 1. Wallets and funds

Everything runs on **Solana mainnet**, so the payments are real. Keep the amounts small.

| Wallet | Role | What it should hold |
| --- | --- | --- |
| **Wallet A** (Phantom or Solflare, in the browser) | The client who pays, and the owner of the token you convert | About **0.03 SOL** for fees, **2 USDC**, about **$3 of a liquid token** (JUP, BONK or JitoSOL), and if possible **about $1 of a small memecoin** (one the audit rates *High slippage* or *Risky*) |
| **Wallet B** (any address you own) | The freelancer who gets paid | Nothing needed. Just copy its address. |

Total cost of the demo: about $1 to $3 plus a few cents in fees.

### 2. Browser

- Use a **separate Chrome profile** with only your wallet extension installed: no bookmarks bar, no other tabs, no personal extensions.
- Set the page zoom to **110%** (Ctrl and +) so text reads well in the video.
- Choose one theme (light or dark) with the toggle in the navbar and keep it for every scene.
- Turn on **Do not disturb** in Windows (Focus assist) so no notifications pop up.
- **Never show a seed phrase or private key.** Unlock the wallet before you start recording.

### 3. Recording tool

Use **OBS Studio** (free) with **Display Capture** of the whole screen, or Loom set to full screen.
Don't use Windows Game Bar or a window-only capture: they miss the wallet's approval pop-up, which judges need to see.

Settings: **1920 × 1080**, **30 fps**, MP4. Turn off the microphone (or leave it on; the audio will be replaced).

---

## Part 2: Test run (do every step once without recording)

Run each step and check the expected result. If something fails, note what you saw and send it to Claude before you record.

| # | Do this | You should see |
| --- | --- | --- |
| T1 | Open the home page and press **Try a sample wallet** (`5tzF…`) | Within 3 to 20 seconds: total value, PnL, a safety grade (A to F), **Diagnosis**, **Explain my loss**, and **Holdings** with *Safe / High slippage / Risky* labels. TSLAx or CRCLx carry a **Tokenized stock** badge. "Powered by CoinGecko API" appears below the report. |
| T2 | Press **Copy link** in the share section and open the link in a new tab | A `/report/…` page with the report card |
| T3 | Connect **Wallet A** and approve the free **sign-in message** in Phantom, then press **Audit my wallet** | Before the audit, **Your wallet** shows your balances. The audit adds your PnL, with **Convert to Safe USDC** on risky or losing holdings. |
| T4 | Press **Convert to Safe USDC** on the memecoin (or open **Convert** in the navbar), choose **25%** | A live quote: USDC you receive, the minimum after slippage, price impact, the difference from the CoinGecko value, and the safety rating. A confirmation box if the token isn't *Safe*. |
| T5 | Sign the conversion in the wallet (optional, it's real) | Success message; USDC arrives in Wallet A |
| T6 | Open **Create invoice**. Name: `Ada's Design Studio`, amount: `1.00`, receiving wallet: **Wallet B**, note: `Logo design, invoice #42`. Press **Create payment link**. | The amount written out in words, the preview "Your client will see", then a payment link and a QR code |
| T7 | **Disconnect** the wallet and open the payment link | The invoice and a **Pay from your phone** Solana Pay QR code |
| T8 | Connect **Wallet A** on the payment page | **Pay with**: Smart Pay preselects a token with a badge such as *No swap · Safe*. Picking another token shows a live quote (refreshed every 30 seconds) and its safety rating. *Risky* tokens are blocked. **Use best token** switches back. |
| T9 | Pick the liquid token (JUP or BONK) and pay. Approve in the wallet pop-up. | The invoice turns **Paid** after on-chain verification |
| T10 | Open the receipt (`/receipt/<invoiceId>`) | **Verified Safe Receipt**: USDC received, what the payer spent and its USD value, safety snapshot, network fee and a **Solscan** link |
| T11 | Open **History** in the navbar | The invoice you created (now **Paid**, with its receipt) under Wallet B, or the invoice you paid under Wallet A, and your recent transactions with Solscan links |

If all eleven pass, create **a fresh invoice** for the real recording (the test one is already paid).

---

## Part 3: Record (scene by scene)

Record each scene as **its own clip**. Retaking one scene is then easy.

Rules for every clip:
- Wait **2 seconds** before your first click and **3 seconds** after the last result appears. The voiceover needs this room.
- Move the mouse **slowly** and rest it on what you want viewers to read. Don't wiggle it.
- When a result appears, **scroll slowly** through it once (about 1 line per second).
- Loading waits are fine: they will be cut or sped up in editing.

The narration under each scene is a draft. Claude will fit it to your footage.

### Scene 1: Hook, 0:00 to 0:12 (`01-hook.mp4`)

**Do:** Show the home page at the top. Rest the mouse, then scroll slowly down to the wallet box.

> Most Solana wallets hold tokens you can't actually spend without losing money. SafeSettle shows you which ones, and lets your clients pay you in exact USDC with whatever they hold.

### Scene 2: Wallet audit, 0:12 to 0:50 (`02-audit.mp4`)

**Do:**
1. Press **Try a sample wallet** (`5tzF…`).
2. When the report loads, stop on the value, PnL and **safety grade**.
3. Scroll to **Diagnosis** and **Explain my loss**; pause 3 seconds on each.
4. Scroll to **Holdings**. Rest the mouse on one *Safe*, one *High slippage* and one *Risky* row so their reasons show, and on a **Tokenized stock** badge.
5. Rest on the **Powered by CoinGecko API** credit.
6. Press **Copy link**, open it in a new tab, and show the report card for 3 seconds.

> Paste any wallet, or try a sample. SafeSettle reads its balances and profit and loss from CoinGecko's onchain API. In seconds you get its value, its PnL and a safety grade. The diagnosis explains in plain words where the losses came from. Every holding is rated Safe, High slippage or Risky, from CoinGecko pool liquidity and holder concentration, and the reason is shown. Tokenized stocks like TSLAx get their own badge, because their liquidity thins out when US markets close. And the result can be shared as a report card.

### Scene 3: Convert to Safe USDC, 0:50 to 1:15 (`03-convert.mp4`)

**Do:**
1. Open **Convert** in the navbar with **Wallet A** connected.
2. Choose the memecoin and **25%**.
3. Pause on the quote: USDC received, price impact, difference from CoinGecko, safety rating.
4. Tick the confirmation if shown, press the convert button, approve in the wallet pop-up, and show the success message.

> Found a risky token? Convert it to safe USDC. Pick how much to sell, and a live Jupiter quote shows the USDC you'll get, the price impact, and how it compares with CoinGecko's price. Anything short of Safe needs your explicit confirmation. You sign in your own wallet: SafeSettle never holds your funds.

### Scene 4: Create an invoice, 1:15 to 1:35 (`04-invoice.mp4`)

**Do:**
1. Open **Create invoice**.
2. Type the name `Ada's Design Studio`, the amount `1.00` (pause so the amount in words shows), paste **Wallet B**, type the note `Logo design, invoice #42`.
3. Rest on the preview **Your client will see**.
4. Press **Create payment link**. Show the link and the QR code for 3 seconds.
5. Press **Copy link**.

> Now the other side: getting paid. A freelancer enters a name, an amount in USDC and a wallet. The amount is written out in words so it can't be misread. One click gives a payment link and a QR code.

### Scene 5: Pay the invoice, 1:35 to 2:25 (`05-pay.mp4`)

**Do:**
1. **Disconnect** the wallet first. Open the payment link in a new tab.
2. Show the invoice and the **Pay from your phone** QR code for 3 seconds.
3. Connect **Wallet A**.
4. Pause on the Smart Pay choice and its badge.
5. Pick a *Risky* token if one is listed, to show it's blocked. Then pick the liquid token (JUP or BONK) and pause on the live quote and safety rating.
6. Press pay, **approve in the wallet pop-up** (the pop-up must be in the recording), and wait for **Paid**.

> The client opens the link. Without a wallet, they can scan a Solana Pay QR code from their phone. Or they connect a wallet. Smart Pay looks at everything they hold and picks the best token: USDC first, then the lowest slippage, using CoinGecko pool depth. Pick another token and you see a live quote and its safety rating. Risky tokens are blocked. One Solana transaction swaps the token through Jupiter and delivers exactly the invoiced USDC to the merchant, with a memo naming the invoice. SafeSettle verifies it on-chain, and the invoice turns Paid.

### Scene 6: Receipt, 2:25 to 2:42 (`06-receipt.mp4`)

**Do:**
1. Scroll through the **Verified Safe Receipt** slowly.
2. Press the **Solscan** link and show the transaction for 3 seconds.

> Every payment gets a Verified Safe Receipt: what the merchant received, what the payer spent and its USD value from CoinGecko, the token's safety snapshot, and a link to the transaction on Solscan.

### Scene 7: Close, 2:42 to 2:55 (`07-close.mp4`)

**Do:** Go back to the home page and hold still for 8 seconds. (Claude adds the end card with the links.)

> SafeSettle: CoinGecko data to see what's really spendable, and Solana to settle it exactly. Try it at safesettle-chi.vercel.app.

---

## Part 4: Send the footage to Claude

1. Put the clips in one folder, for example `C:\Users\HELLO\Documents\safesettle-video\raw\`, named as above (`01-hook.mp4` to `07-close.mp4`). Extra takes can be called `05-pay-take2.mp4`.
2. Tell Claude:
   - the folder path,
   - which service holds your **cloned voice** (for example ElevenLabs or HeyGen) and the voice's ID. Put the service's API key in an environment variable on your computer rather than pasting it in chat,
   - your X handle and the team's handles for the end card,
   - any music preference (or "no music").
3. Claude then times the narration to the clips, generates the voiceover, cuts the loading waits, adds zooms on key figures, captions, a title and an end card (live link, GitHub repo, "Powered by CoinGecko API"), and renders one MP4 under 3 minutes.

## Before you submit the video

- [ ] Length is **3:00 or less**
- [ ] Every screen is the real live app, with real results (no mock-ups: they disqualify)
- [ ] The CoinGecko credit is visible at least once, and CoinGecko is named in the voiceover
- [ ] A real Solana transaction is shown: wallet approval, **Paid**, and Solscan
- [ ] No seed phrase, private key or API key anywhere on screen
- [ ] Uploaded to YouTube (unlisted is fine), Loom or X, and the link is in the submission before **15 Dec 2026, 23:59 UTC**
