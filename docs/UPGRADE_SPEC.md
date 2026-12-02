# LikeArena — אפיון שדרוג: התאמה להתנהגות Arena

> סטטוס: **אושר** · כל השלבים (A–F) הושלמו (2026-12-02) · תאריך: 2026-11-30
> מבוסס על סקירת קוד מלאה (frontend + backend) ובדיקה חיה בדפדפן.

---

## 0. תקציר

הבסיס של המערכת טוב: יש ממשק בסגנון Arena, 8 מודולים, ומנוע SimPy שעובר 20 בדיקות. אבל יש שלוש בעיות שורש:

1. **עריכה לא אמינה.** אי אפשר למחוק מודול מהמקלדת. Undo מדלג על פעולות ומאבד שינויים. הבחירה (selection) לא נשמרת על הקנבס.
2. **שמירה ופתיחה בסיסיות מדי.** "Save" מוריד קובץ חדש לתיקיית ההורדות בכל פעם. אין אזהרה על שינויים שלא נשמרו, הקיצורים Ctrl+S/O/N לא עובדים, ואין בדיקה של הקובץ בזמן פתיחה.
3. **המנוע לא נאמן ל-Arena.** חלק מהשדות בדיאלוגים לא משפיעים על הסימולציה (כמות משאב, עדיפות, Time Between, Schedules). התוצאות של מודול Record לא מוחזרות. בנוסף יש פרצת אבטחה: `eval` רץ על קלט מהמשתמש בשרת ציבורי.

הצעה: ארבעה שלבים (A–D). השלב הראשון מטפל בדיוק במה שהעלית: מחיקה, Undo ושמירה.

---

## 1. ממצאים — עריכה, מחיקה ו-Undo

| # | בעיה | אומת בדפדפן | מיקום |
|---|------|:-:|------|
| E1 | **מחיקה מהמקלדת לא עובדת.** כל node מקבל `selected: false` קבוע, ולכן React Flow אף פעם לא רואה node כנבחר. מקש Delete מוחק רק nodes נבחרים, כלומר אף אחד. | ✅ | `frontend/src/editor/FlowchartView.tsx:39` |
| E2 | **ב-Mac המקש הוא Backspace**, אבל מוגדר רק `deleteKeyCode="Delete"`. | ✅ | `FlowchartView.tsx:146` |
| E3 | **אי אפשר לבחור חץ (edge) ולמחוק אותו.** גם ל-edges אין מצב בחירה. | — | `FlowchartView.tsx:43-54` |
| E4 | **הפעולה הראשונה במודל לא ניתנת לביטול.** ה-history מתחיל ריק בלי snapshot של המצב ההתחלתי. | ✅ | `store/modelStore.ts:193-220` |
| E5 | **Edit › Delete רושם שתי פעולות ב-history** (deleteNodes ואחריו deleteEdges). ה-Undo הראשון לא עושה כלום. | ✅ | `components/MenuBar.tsx:118-121` |
| E6 | **הזזת מודול לא נרשמת ב-history**, ולכן אי אפשר לבטל אותה. אם מבטלים פעולה מאוחרת יותר, המיקום "קופץ" למקום ישן. | — | `modelStore.ts:128-133` |
| E7 | **עריכה ב-Spreadsheet (Entity, Resource וכו') לא נרשמת ב-history.** Undo של פעולה מאוחרת יותר **מוחק בשקט** את העריכות האלה. | — | `modelStore.ts:160-187` |
| E8 | גם שינויים ב-Run Setup ובכותרת המודל לא נשמרים ב-history. | — | `modelStore.ts:186-187` |
| E9 | **Ctrl+Z נתפס גם בתוך שדות טקסט**, כך שאי אפשר לבטל הקלדה בתוך דיאלוג. Cmd+Shift+Z (Redo ב-Mac) לא נתמך. | — | `App.tsx:79-84` |
| E10 | מחיקה של כמה nodes יחד יוצרת רשומת history לכל node בנפרד. | — | `FlowchartView.tsx:69-71` |
| E11 | **שמות לא ייחודיים.** מחיקה של "Create 1" והוספה מחדש יוצרות "Create 2" כפול. ב-Arena שמות מודולים ייחודיים, והמנוע מזהה תורים לפי שם. | — | `modelStore.ts:107-108` |
| E12 | מיקום ה-drop מחושב בפיקסלי מסך, בלי להתחשב בזום ובגלילה. ה-module נוחת במקום הלא נכון. | ✅ | `FlowchartView.tsx:108-112` |
| E13 | **אין שום UI למחיקת שורה ב-Spreadsheet**, למרות שפונקציות המחיקה קיימות ב-store. | — | `components/SpreadsheetView.tsx` |
| E14 | ב-Spreadsheet, כל הקשה נכתבת ישר ל-store, ושדה מספרי לא מאפשר להקליד 0 או לרוקן אותו (`Number(v) \|\| 1`). | — | `SpreadsheetView.tsx:110` |
| E15 | Enter בדיאלוג סוגר אותו גם כשהפוקוס ב-textarea (למשל Description). | — | `dialogs/DialogBase.tsx:19` |
| E16 | אין Cut, Copy, Paste או Duplicate, ואין תפריט קליק ימני. כל אלה קיימים ב-Arena. | — | — |

### התנהגות יעד (כמו ב-Arena)

- **בחירה:** קליק בוחר. Shift+קליק מוסיף לבחירה. גרירה על רקע ריק בוחרת במלבן. Cmd/Ctrl+A בוחר הכול. אפשר לבחור גם חצים.
- **מחיקה:** Delete או Backspace, Edit › Delete, או קליק ימני › Delete. מחיקת מודול מוחקת גם את החיבורים שלו. כל מחיקה, גם של כמה פריטים, היא **פעולת Undo אחת**.
- **Undo/Redo:** כל שינוי במודל הוא פעולה אחת ב-history: הוספה, מחיקה, גרירה (נרשמת בסוף הגרירה), חיבור, OK בדיאלוג, עריכת תא ב-Spreadsheet (נרשמת ב-blur), Run Setup, הדבקה ושכפול.
  - בתפריט יופיע שם הפעולה, למשל "Undo Delete 2 modules".
  - קיצורים: Cmd/Ctrl+Z ל-Undo. Cmd/Ctrl+Shift+Z או Ctrl+Y ל-Redo.
  - הקיצורים לא פועלים כשהפוקוס בתוך שדה טקסט.
  - עד 100 צעדים. ה-snapshots ישתמשו ב-structural sharing של immer, בלי JSON clone.
  - הסימון "Modified" ייקבע לפי השוואה למצב השמור האחרון. אם עושים Undo חזרה למצב השמור, הכוכבית נעלמת.
- **Cut/Copy/Paste/Duplicate:** Cmd+X/C/V/D. מודולים מודבקים מקבלים שמות ייחודיים חדשים. חיבורים בין מודולים שהועתקו יחד נשמרים.
- **Spreadsheet:** עמודת מחיקה בכל שורה, וגם מקש Delete על שורה נבחרת. מחיקת Resource שיש לו הפניות (למשל מ-Process 1) תציג אזהרה עם רשימת ההפניות.

---

## 2. ממצאים — שמירה ופתיחה של קבצים

| # | בעיה | מיקום |
|---|------|------|
| F1 | **"Save" לא שומר לאותו קובץ.** כל שמירה מורידה קובץ חדש לתיקיית ההורדות (`model.json`, `model (1).json`...). "Save As" זהה ל-Save. | `MenuBar.tsx:61-72` |
| F2 | **אין אזהרה על שינויים שלא נשמרו** לפני New, לפני Open או בסגירת הטאב. עבודה נמחקת בלי התראה. | `MenuBar.tsx:100` |
| F3 | **רענון הדף מוחק הכול.** אין שמירה אוטומטית ואין שחזור אחרי קריסה. | — |
| F4 | הקיצורים Ctrl+S, Ctrl+O ו-Ctrl+N מוצגים בתפריט אבל לא ממומשים. Ctrl+S פותח את "שמור דף" של הדפדפן. | `App.tsx:79-84` |
| F5 | פתיחת קובץ לא בודקת שהתוכן תקין. קובץ JSON לא תקין או ישן עלול להפיל את האפליקציה בזמן ריצה. | `MenuBar.tsx:84` |
| F6 | הקוד של Save ו-Open מועתק פעמיים (MenuBar ו-Toolbars). | `Toolbars.tsx:29-62` |
| F7 | `revokeObjectURL` נקרא מיד אחרי `click()`. ב-Safari זה עלול לבטל את ההורדה. | `MenuBar.tsx:69` |

### התנהגות יעד

- **Save (Cmd/Ctrl+S):**
  - ב-Chrome וב-Edge נשתמש ב-File System Access API. בשמירה הראשונה נפתח חלון "שמור בשם" רגיל של מערכת ההפעלה, ומכאן והלאה Save כותב **לאותו קובץ במחשב** בלי לשאול.
  - ב-Safari וב-Firefox (בלי ה-API הזה) יורד קובץ בשם המודל.
- **Save As (Cmd/Ctrl+Shift+S):** תמיד בוחרים מיקום ושם חדשים.
- **Open (Cmd/Ctrl+O):** חלון בחירת קובץ.
  - הקובץ עובר ולידציה מלאה מול schema (zod כבר מותקן) ו**מיגרציה לפי גרסה**. קבצים ישנים ייפתחו גם אחרי שהפורמט ישתנה.
  - אם הקובץ פגום, תוצג הודעה ברורה שמציינת איזה שדה שגוי, והמודל הנוכחי לא ייפגע.
- **New (Cmd/Ctrl+N):** "Save changes to X?" עם האפשרויות Save / Don't Save / Cancel, כמו ב-Arena. אותה שאלה תוצג לפני Open.
- **סגירת טאב או רענון עם שינויים לא שמורים:** אזהרה של הדפדפן (`beforeunload`).
- **Autosave ושחזור:**
  - כל שינוי נשמר אוטומטית ל-IndexedDB אחרי כמה שניות.
  - בטעינה, אם יש עותק שלא נשמר לקובץ, תופיע הודעה: "נמצא מודל שלא נשמר מ-[זמן]. לשחזר?"
- **Recent Files:** ב-File › Recent יוצגו 5 הקבצים האחרונים. ב-Chrome אפשר לפתוח אותם מחדש בקליק, בכפוף לאישור הרשאה.
- **שורת הכותרת:** מציגה את שם הקובץ ואת הסימן `*` כשיש שינויים.
- **פורמט הקובץ:** JSON עם שדה `format: "likearena"` ו-`version`. הסיומת המוצעת היא `.likearena`. Open יקבל גם `.json`.

---

## 3. ממצאים — נאמנות ל-Arena בעורך

| # | פער | התנהגות Arena |
|---|-----|---------------|
| A1 | Process עם Seize לא מוסיף Resource ו-Queue ל-Spreadsheet. | Arena יוצר אוטומטית `Resource 1` ו-`Process 1.Queue` בטבלאות הנתונים. |
| A2 | אין חוקי חיבור. אפשר לחבר כמה חיצים מאותה יציאה, ואז המנוע **משכפל** את הישות. | ב-Arena כל נקודת יציאה מקבלת חיבור אחד בלבד. אין כניסה ל-Create ואין יציאה מ-Dispose. |
| A3 | ב-Decide מסוג N-Way אין נקודות יציאה ל-outputs נוספים, ולכן ישויות נעלמות. | ב-Arena יש יציאה לכל תנאי, ובנוסף יציאת Else. |
| A4 | Spreadsheet קיים רק למודולי נתונים. | ב-Arena קליק על מודול flowchart מציג טבלה עם כל המודולים מאותו סוג, וניתן לערוך אותה. |
| A5 | אין Check Model. שגיאות מתגלות רק בזמן הריצה, או שלא מתגלות בכלל. | F4 › Check Model מציג רשימת שגיאות עם כפתור "Find" שמסמן את המודול הבעייתי. ה-endpoint `/api/validate` כבר קיים אבל לא מחובר ל-UI. |
| A6 | אין Auto-Connect. | אם מודול נבחר ומוסיפים מודול חדש, Arena מחבר ביניהם אוטומטית. |
| A7 | הגיליונות Schedule ו-Set לקריאה בלבד. אי אפשר לערוך שם, ערכים או חברים. | ב-Arena אלה טבלאות שניתן לערוך, עם עורך משנה (Durations, Members). |
| A8 | **UI דקורטיבי שסותר את כלל #1 ב-CLAUDE.md:** Run › Go רק מציג הודעה. Pause, Fast-Forward ו-Step מזויפים. Arrange, Help, Exit ו-Process Type=SubModel לא עושים כלום. | צריך לממש אותם או להסיר אותם. |

---

## 4. ממצאים — מנוע הסימולציה (backend)

### קריטי

| # | בעיה | מיקום |
|---|------|------|
| S1 | **פרצת אבטחה: `eval()` על ביטויים מהמשתמש** ב-Decide, Assign ו-Record. גם עם `__builtins__` ריק אפשר לברוח מה-sandbox ולהריץ קוד על השרת ב-Vercel. צריך להחליף ב-**parser ייעודי לביטויי Arena**. | `engine.py:366, 516, 575` |
| S2 | **ביטויי Arena לא נתמכים:** `TNOW`, `NQ(...)`, `NR(...)`, `MR(...)`, `EXPO(5)` בתוך ביטוי, `.AND.`/`.OR.`, `<>`, `==`. כרגע כל שגיאה מחזירה בשקט `True` או `0`. | `engine.py:365-369` |
| S3 | **Quantity של משאב לא נלקח בחשבון.** תמיד נתפסת יחידה אחת. | `engine.py:275-288` |
| S4 | **"Delay Release" לא משחרר כלום**, ו-"Seize Delay" אף פעם לא משוחרר. כתוצאה מזה המשאב נתקע עד סוף הריצה. ב-Arena הישות מחזיקה את המשאב בין מודולים. | `engine.py:322-336` |
| S5 | **תוצאות Record (Counters ו-Tallies) לא מוחזרות בכלל**, כך שהמודול חסר תועלת. "Time Between" ו-"Entity Statistics" לא ממומשים (`pass`). | `engine.py:154-156, 562-565` |
| S6 | **Batch משתמש ב-busy-wait** (polling כל 0.001 יחידות זמן). זה איטי ומעוות את הסטטיסטיקה. "By Attribute" ו-"Save Criterion" לא ממומשים, ולתור של ה-Batch אין סטטיסטיקה. | `engine.py:431-434` |
| S7 | ישות שמגיעה למודול בלי יציאה **נעלמת בשקט**. Arena מתריע על זה ב-Check Model. | `engine.py:339-341` |

### נאמנות

- **Priority** ב-Process לא נלקח בחשבון. צריך `PriorityResource`.
- **Queue discipline** (FIFO/LIFO/Attribute) מה-Spreadsheet לא נלקח בחשבון.
- **Resource "Infinite Capacity" ו-"Based on Schedule"** לא נלקחים בחשבון. גם Schedules באופן כללי לא נתמכים, ולכן אי אפשר להגדיר משמרות.
- **Run Setup:**
  - אין הפרדה בין Base Time Units לבין יחידות Replication Length.
  - Hours per Day ו-Terminating Condition לא נלקחים בחשבון.
  - **ה-seed קבוע בקוד** (`12345` ב-`Toolbars.tsx:122`) ולא נשמר במודל.
- **Create:** `entitiesPerArrival` כביטוי לא נתמך. `firstCreation` לא מומר ליחידות.
- **Assign:** סוגי Entity Type, Picture ו-Other לא ממומשים.
- **Dispose:** הדגל `recordEntityStatistics` לא נלקח בחשבון.
- **Separate:** סטטיסטיקה של חברי Batch זמני לא מטופלת.

### דוחות

- הדוח הנוכחי מציג 3 טבלאות חלקיות.
- **יעד: Category Overview כמו ב-Arena**, עם Key Performance Indicators ועם הסעיפים:
  - **Entity:** VA, NVA, Wait, Transfer, Other ו-Total, וגם Number In, Number Out ו-WIP.
  - **Process:** זמנים ומספר ישויות לכל Process.
  - **Queue**
  - **Resource:** Instantaneous Util, Scheduled Util, Number Busy ו-Total Number Seized.
  - **User Specified:** Counters ו-Tallies.
- כל ערך יוצג עם **Average, Half Width, Minimum Average ו-Maximum Average** על פני ה-replications.
- ייצוא ל-CSV והדפסה.

### Vercel

- Function מוגבלת ל-60 שניות, ותגובת `events` יכולה להיות ענקית.
- צריך תקרה על מספר ה-events ומגבלה על מספר replications ואורך ריצה, עם הודעה ברורה כשעוברים אותן.

---

## 5. בדיקות

- **Frontend: 0 בדיקות** (Vitest מוגדר אבל אין קבצי בדיקה). זה סותר את כלל #2 וכלל #5.
- ייכתבו:
  - בדיקות store ל-undo/redo/delete/paste.
  - round-trip של save→open.
  - מיגרציית גרסאות.
  - בדיקות **Playwright** לתרחישים מלאים: גרירה, חיבור, מחיקה במקלדת, undo, שמירה, פתיחה, ריצה.
- **Backend:**
  - בדיקות ל-parser הביטויים, כולל בדיקות אבטחה שמוודאות שאי אפשר להריץ קוד.
  - בדיקה לכל תיקון מנוע.
  - ולידציה אנליטית: M/M/c, טנדם (Jackson), ו-M/M/1 עם עדיפויות.

---

## 6. תוכנית שלבים

### שלב A — עריכה ושמירה אמינות (הנקודות שהעלית) ✅ הושלם
1. כתיבה מחדש של history:
   - Transactions עם baseline.
   - כל פעולה היא entry אחד, עם labels.
   - Undo ו-Redo כוללים את ה-Spreadsheet, Run Setup והזזות.
   - "Modified" נקבע לפי השוואה למצב השמור.
2. בחירה ומחיקה:
   - selection מבוקר עם `applyNodeChanges`.
   - Delete/Backspace.
   - בחירה ומחיקה של חצים.
   - בחירה במלבן.
   - תפריט קליק ימני.
3. Cut/Copy/Paste/Duplicate עם שמות ייחודיים.
4. Spreadsheet:
   - מחיקת שורות עם בדיקת הפניות.
   - commit ב-blur.
   - שדות מספר תקינים.
   - עריכה מלאה של Schedule ו-Set.
5. קבצים: Save, Save As, Open עם File System Access API ו-fallback, ולידציה ומיגרציה, Save changes?, beforeunload, autosave ושחזור, Recent files.
6. קיצורי מקלדת מלאים שמכבדים פוקוס בשדות טקסט. תיקון drop position ותיקון Enter ב-textarea.
7. בדיקות Vitest ו-Playwright לכל הנ"ל.

### שלב B — העורך מתנהג כמו Arena ✅ הושלם
- Auto-create של Resource ו-Queue מ-Process.
- חוקי חיבור.
- N-Way Decide.
- Spreadsheet למודולי flowchart.
- Auto-Connect.
- Check Model (F4) עם Find.
- הסרה או מימוש של כל ה-UI הדקורטיבי.

### שלב C — מנוע נאמן ל-Arena ✅ הושלם
- parser ביטויים בטוח (S1, S2).
- Process: כמות, עדיפות, Delay Release, ישות שמחזיקה משאב (S3, S4).
- Queue disciplines, Schedules, Infinite Capacity.
- Batch מבוסס events (S6).
- Record מלא (S5).
- Run Setup מלא, כולל seed.
- דוח Category Overview.
- מגבלות Vercel.
- ולידציה אנליטית.

### שלב D — ריצה ואנימציה ✅ הושלם
- Go, Pause, Step, Fast-Forward ו-End אמיתיים, מבוססי השמעה של events בצד הלקוח. הזמן רץ לפי שעון סימולציה ולא לפי frame rate (כלל #6).
- תור מונפש מעל Process.
- ישויות נעות על החיצים.
- שעון סימולציה וסטטוס משאבים חי.

### שלב E — Advanced Process (נוסף בעקבות חוברת התרגילים, ראה docs/BOOKLET_COVERAGE.md) ✅ הושלם (Statistic module ו-Preempt לא נכללו)
- Hold (Wait for Signal / Scan for Condition) + Signal — שוק מחנה יהודה
- Failure data module (ספירה וזמן) — רבנות 4, הפסקות מכונה ב-ROUTE
- Seize / Delay / Release כמודולים נפרדים, Match, Statistic

### שלב F — Advanced Transfer + קבצים (נוסף בעקבות חוברת התרגילים) ✅ הושלם (Enter/Leave/PickStation ו-Write to File לא נכללו)
- Station, Route, Sequence, Enter/Leave — המפעל (ROUTE)
- Transporter, Distance, Request, Transport, Free — מלגזות, שינוע, בית מלאכה, מוסך
- Conveyor, Segment, Access, Convey, Exit, Start/Stop — המסוע
- ReadWrite + File (CSV שמועלה למודל) — קריאה מקובץ

### שלב G — סרגלי הכלים של Arena ✅ הושלם (2026-12-02)

**הבעיה:** יש היום שורת כלים אחת וקטנה. ב-Arena יש כמה סרגלים, וחסרים בעיקר כלי ה-**Animate**: שעון, משתנה, גרף וכו', שמוסיפים לקנבס ומתעדכנים בזמן ריצה.

**G1 — סרגל Standard מלא** (פעולות שכבר קיימות בתפריטים, בלחיצה אחת):
- Cut, Copy, Paste ו-Delete.
- Zoom In, Zoom Out, Fit, ותיבת אחוז זום.
- Grid ו-Snap (כפתורי מצב).
- Check Model (F4).
- Find: חיפוש מודול לפי שם.
- Print של הקנבס.
- סרגל Arrange: יישור, חלוקה, Bring to Front ו-Send to Back.

**G2 — סרגל Animate** (העיקר). כל אובייקט מונח על הקנבס, נערך בדיאלוג, נשמר במודל ומתעדכן בזמן האנימציה. גם בעריכה רואים אותו, עם ערך 0.

| אובייקט | מה מציג | הגדרות |
|---|---|---|
| **Clock** | זמן הסימולציה כשעון (hh:mm), לפי שעת התחלה (למשל 06:00) | שעת התחלה, פורמט 12/24 |
| **Date** | תאריך ושעה | תאריך התחלה |
| **Variable** | ערך של ביטוי בזמן אמת | ביטוי, ספרות אחרי הנקודה, צבע וגודל |
| **Level** | מד מילוי (עמודה) לביטוי | ביטוי, מינימום ומקסימום |
| **Plot** | גרף של ביטוי אחד או יותר לאורך זמן הריצה | ביטויים, צבעים, ציר Y, טווח זמן |
| **Histogram** | התפלגות חיה של ביטוי | ביטוי, תאים |
| **Queue** | תור מונפש שמציבים בכל מקום על הקנבס | שם התור |
| **Resource** | תמונת משאב עם מצבים (Idle, Busy, Failed, Inactive) | שם המשאב |

- **מימוש:** השרת מחשב ורושם את ערכי הביטויים של אובייקטי האנימציה כשהם משתנים, ב-Replication 1. האנימציה מציגה אותם לפי זמן הסימולציה, כך שהתוצאות לא תלויות בקצב הפריימים (כלל 6).

**G3 — סרגל Draw** (רקע ותוויות לאנימציה, כמו ב-Arena):
- Line, Box, Ellipse ו-Text.
- צבע קו, צבע מילוי ועובי קו.
- גרירה, שינוי גודל, מחיקה ו-Undo כמו במודולים.

**סדר מוצע:** G1, אחר כך G2, ואחר כך G3. G2 הוא הגדול והחשוב, כי הוא מוסיף את השעון.

---

## 7. החלטות שצריך ממך

1. **סדר השלבים:** האם להתחיל בשלב A ואחריו C, B, D? (מומלץ.)
2. **סיומת קובץ:** `.likearena`, או להישאר עם `.json`? המלצה: `.likearena`, ו-Open יקבל גם `.json`.
3. **דפדפן עיקרי:** שמירה ישירה לאותו קובץ במחשב עובדת ב-Chrome וב-Edge. ב-Safari ייעשה fallback להורדה. באיזה דפדפן אתה עובד?
4. **שפת הממשק:** להשאיר את הממשק באנגלית כמו ב-Arena? (מומלץ.)
