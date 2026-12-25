import type { PublishedPolicy } from './policy-publication';

export const privacyPolicy: PublishedPolicy = {
  version: '1.0',
  effectiveDate: '2026-12-26',
  sections: {
    en: [
      {
        heading: "About RiichiMan",
        paragraphs: [
          "RiichiMan is a personal project based in Hong Kong. We provide tools for learning and practicing Japanese mahjong at riichiman.com. For questions about this policy, contact us at support@riichiman.com.",
        ],
      },
      {
        heading: "Account information",
        paragraphs: [
          "You can use RiichiMan's public tools as a Guest. To create an Account, you must provide an email address, a Username, and a password. A Nickname is optional. If you leave it blank, we use the Username as you entered it.",
          "Clerk processes your email address, verifies that you can receive email there, and handles your Username, password authentication, sign-in sessions, and password resets. Clerk also processes information about your browser and requests to help secure Accounts and detect abuse.",
          "We keep a RiichiMan Account ID, its link to your Clerk user ID, and your Nickname in Cloudflare D1. We use this information to retrieve your profile when you sign in and save changes to your Nickname. When Terms agreement is required during sign-up, we keep the Terms version you accepted and the time of acceptance with your Account to record your agreement.",
        ],
      },
      {
        heading: "Cookies and browser preferences",
        paragraphs: [
          "Clerk uses cookies to run and secure sign-in sessions. RiichiMan stores your selected language and the calculator's Auto order preference in your browser so it can remember them when you return. During Account setup, the browser may temporarily store your pending Nickname and clears it after setup succeeds. You can clear site storage in your browser. Clearing it can reset preferences or end your session, depending on what you clear.",
        ],
      },
      {
        heading: "Hosting, security, and performance",
        paragraphs: [
          "Cloudflare delivers the website, runs the Account profile service, and hosts the Account profile database. Cloudflare and Clerk handle network and browser information, such as IP addresses and information sent with requests, to deliver and protect those services.",
          "We use Cloudflare Web Analytics to measure page load and responsiveness. Its performance beacon uses no cookies or other browser storage. Cloudflare discards the IP address it receives in handling the beacon request. The site is configured to exclude visitors whose estimated location is in the European Economic Area, the United Kingdom, or Switzerland from this measurement.",
        ],
      },
      {
        heading: "Retention and your information",
        paragraphs: [
          "We keep your Account profile and any record of your agreement to the Terms while your Account is open. If you start sign-up and agree to the Terms, we temporarily store the sign-up identifier, the Terms version, and the time of agreement. We remove that temporary record when we save the agreement with your profile. If you leave sign-up unfinished, the record may remain until we review and remove it.",
          "You can update your Username and Nickname in Account settings. You have the right to request access to and correction of your personal data. To make a request or ask us to close your Account and delete your data, email the RiichiMan site operator at support@riichiman.com. If you have an Account, use the email address you verified at sign-up. Tell us what you would like us to do. Never send your password or a verification code.",
          "Before acting on a request, we may ask you to confirm that you control the email address linked to your Account. If you no longer have access to it, tell us so we can discuss another way to verify your identity. We use the information in your request to verify, handle, and respond to it.",
          "When we close your Account, we delete your Clerk user record and remove your RiichiMan profile and its Terms agreement record from the active Cloudflare D1 database, unless we must retain specific information by law. Deleted records may remain in database backups until the recovery period ends. You can clear preferences and any unfinished Nickname draft from your browser by clearing site data.",
        ],
      },
      {
        heading: "Updates",
        paragraphs: [
          "We will post updates to this policy at riichiman.com with a new version and effective date.",
        ],
      },
    ],
    'zh-Hant': [
      {
        heading: "關於 RiichiMan",
        paragraphs: [
          "RiichiMan 是一個以香港為基地的個人專案。我們在 riichiman.com 提供日本麻將的學習與練習工具。若對本政策有疑問，請寄信至 support@riichiman.com 與我們聯絡。",
        ],
      },
      {
        heading: "帳號資料",
        paragraphs: [
          "你可以用訪客身分使用 RiichiMan 的公開工具。若要建立帳號，你必須提供電子郵件地址、使用者名稱和密碼。暱稱可自行選填。若留空，我們會使用你輸入的使用者名稱作為暱稱。",
          "Clerk 會處理你的電子郵件地址、驗證你可以在該地址收信，並處理你的使用者名稱、密碼驗證、登入工作階段及密碼重設。Clerk 也會處理瀏覽器與請求的相關資訊，以協助保護帳號和偵測濫用行為。",
          "我們會在 Cloudflare D1 儲存 RiichiMan 帳號 ID、對應的 Clerk 使用者 ID，以及你的暱稱。我們會使用這些資料，在你登入時載入你的個人資料，並儲存暱稱變更。建立帳號時若須同意服務條款，我們會將你同意的條款版本與同意時間和帳號一併保存，以記錄你的同意。",
        ],
      },
      {
        heading: "Cookie 與瀏覽器偏好設定",
        paragraphs: [
          "Clerk 使用 Cookie 來維持及保護登入工作階段。RiichiMan 會在你的瀏覽器儲存選用的語言及計算器的「自動排序」偏好設定，以便你下次使用時沿用。設定帳號期間，瀏覽器可能會暫時儲存待提交的暱稱，並在設定成功後清除。你可以在瀏覽器中清除網站儲存的資料。依清除的資料而定，偏好設定可能會重設，登入工作階段也可能會結束。",
        ],
      },
      {
        heading: "網站代管、安全與效能",
        paragraphs: [
          "Cloudflare 負責提供網站內容、執行帳號資料服務，並代管帳號資料庫。Cloudflare 和 Clerk 會處理 IP 位址等網路資訊，以及瀏覽器隨請求傳送的資訊，以提供及保護這些服務。",
          "我們使用 Cloudflare Web Analytics 測量網頁載入速度及回應效能。其效能監測程式不使用 Cookie 或其他瀏覽器儲存空間。Cloudflare 在處理該監測請求時，會捨棄收到的 IP 位址。本網站的設定會將推估位於歐洲經濟區、英國或瑞士的訪客排除在這項測量之外。",
        ],
      },
      {
        heading: "資料保存與你的個人資料",
        paragraphs: [
          "在你的帳號存續期間，我們會保存你的帳號資料及你同意服務條款的紀錄。當你開始註冊並同意服務條款時，我們會暫時儲存註冊識別碼、條款版本及同意時間。將同意紀錄存入你的帳號資料後，我們會刪除這筆暫存紀錄。如果你未完成註冊，這筆紀錄可能會保留至我們檢查並刪除為止。",
          "你可以在帳號設定中更新使用者名稱和暱稱。你有權要求查閱及更正你的個人資料。如要提出要求，或請我們關閉帳號並刪除你的資料，請寄信至 support@riichiman.com 聯絡 RiichiMan 網站營運者。如果你已有帳號，請使用註冊時驗證過的電子郵件地址來信，並說明你的要求。請勿寄送密碼或驗證碼。",
          "處理要求前，我們可能會請你確認你能使用與帳號連結的電子郵件地址。如果你已無法使用該地址，請告訴我們，以便討論其他身分驗證方式。我們會使用你在來信中提供的資料來核實、處理及回覆你的要求。",
          "關閉帳號時，我們會刪除你在 Clerk 的使用者紀錄，並從使用中的 Cloudflare D1 資料庫移除你的 RiichiMan 帳號資料及服務條款同意紀錄。若法律要求保留特定資料，我們會依規定保存。已刪除的紀錄可能會留在資料庫備份中，直到備份復原期限屆滿。你可以清除瀏覽器中的網站資料，移除偏好設定及尚未提交的暱稱草稿。",
        ],
      },
      {
        heading: "政策更新",
        paragraphs: [
          "本政策如有更新，我們會在 riichiman.com 公布新版本及其生效日期。",
        ],
      },
    ],
  },
};
