# 💸 Splitwise + UPI — Shared Expenses & Receipt Settlement Engine

A mobile-first, full-stack **Progressive Web App (PWA)** for splitting group expenses, scanning restaurant bills with **itemized OCR**, simplifying group debts, and settling up directly via **UPI deep-links & QR codes**.

🌐 **Live App:** [https://splitwise-upi-seven.vercel.app](https://splitwise-upi-seven.vercel.app)  
⚙️ **Backend API:** [https://splitwise-upi-khhs.onrender.com](https://splitwise-upi-khhs.onrender.com)

> **Note:** The backend runs on Render's free tier, so the first request after 15 minutes of inactivity may take ~40–50 seconds to wake up.

---

## 🎥 Demo

![Splitwise + UPI Demo](./docs/demo.gif)

### Try It Live (Demo Account)
| Field | Value |
| :--- | :--- |
| **Email** | `demo@example.com` |
| **Password** | `demo123` |

---

## ✨ Key Features

* **📸 Itemized Receipt OCR (Tesseract / Tess4J):** Upload a bill image or `.txt` receipt to automatically extract merchant name, line items, quantities, GST/tax, discounts, and grand total—with smart handling for GST-inclusive vs. GST-exclusive bills.
* **🍽️ Flexible Expense Splitting:**
  * **Equal, Exact, & Percentage** splits.
  * **Itemized ("By Items")** splits with pro-rata tax and discount allocation.
  * **Split into Units:** Break multi-quantity dishes (e.g., 2 Biryanis) into individual rows when one person eats a full portion and two people share the other.
  * **Assign by Qty:** Use `- / +` steppers to assign exact item counts per person (e.g., 2 Butter Naans to Person A, 4 to Person B).
* **🧮 Min-Cash-Flow Debt Simplification:** Automatically minimizes the number of transfers required to settle all balances in a group.
* **📱 UPI Settlement & Verification Workflow:** Generate instant UPI deep-links and scannable QR codes (`upi://pay?...`), mark payments as paid, and let recipients **Confirm** or **Dispute** settlements with real-time notifications.
* **💬 WhatsApp Export & Invite Links:** Share one-click group invite links and formatted WhatsApp expense/balance summaries.
* **📲 Mobile-First PWA:** Installable on Android and iOS home screens with a responsive fintech UI.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, Vite, Axios, Lucide Icons, PWA (Service Worker + Manifest) |
| **Backend** | Java, Spring Boot, Spring Security (JWT), Hibernate / JPA |
| **OCR Engine** | Tesseract / Tess4J (`eng.traineddata` with grayscale & bicubic preprocessing) |
| **Database** | MySQL (Hosted on **TiDB Cloud**) |
| **Deployment** | **Vercel** (Frontend), **Render** (Dockerized Spring Boot Backend) |

---

## 🏗️ Architecture Overview

```text
[ React + Vite PWA (Vercel) ]
             │
             │  REST API + JWT Auth
             ▼
[ Spring Boot Backend (Render / Docker) ]
     ├── Expense & Min-Cash-Flow Engine
     ├── UPI Deep-Link & Settlement Workflow
     ├── Tess4J / Tesseract OCR Parser
     └── Spring Data JPA ──► [ MySQL (TiDB Cloud) ]
