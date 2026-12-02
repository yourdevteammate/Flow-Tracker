# Flow Tracker User Guide

This guide describes what Flow Tracker does today. Only the features that exist in the app are covered. Anything that is not confirmed is listed under [Needs verification](#7-needs-verification). All names, projects and numbers in the examples are made up.

---

## 1. Overview

Flow Tracker is a time-tracking and project-management app for agencies and service teams. It brings together projects, tasks, timers, timesheets, planning, reports, project costs and finance in one place, split into separate workspaces inside your company.

- **Owners** run the company account. They see every project and person, set member rates and see project costs, import card statements, approve timesheets, manage roles and workspaces, and connect other tools.
- **Managers** run day-to-day work. They create projects and teams, plan work, see team time and reports, and manage clients, expenses, invoices and revenue. They never see member rates or project costs.
- **Members** do the work. They track their own time, work on their tasks, post project updates and see only their own hours and progress.
- **Guests** see only the projects they have been added to.

The left side has two columns. A narrow rail holds **Home**, **My Work**, **Projects**, **Team**, **Reports**, **Finance** and **Admin**. A panel next to it holds the pages for the area you picked. You only see the areas your role allows.

---

## 2. Roles and permissions

| What | Owner | Manager | Member | Guest |
|---|---|---|---|---|
| Track own time, My Time, My Tasks, My Progress | Yes | Yes | Yes | Yes |
| See other people's time (Team Time, People Progress, team reports) | Yes | Yes | **No, own data only** | No |
| See projects | All | All, including private | Workspace projects plus private ones they belong to | Only projects they were added to |
| Create projects | Yes | Yes | Yes, unless the company turns this off | No |
| Edit project lead and GitHub link | Yes | Yes | No | No |
| Set a manual health override | Yes | Yes | Only if they are the project lead | No |
| Clients, Expenses, Invoices, Revenue | Yes | Yes | No | No |
| Splitwise (shared expenses between people) | Yes, can manage all | Yes, can manage all | Own expenses | Own expenses |
| Planner and Teams management | Yes | Yes | View only (Teams) | No |
| **Member monthly rates** | **Owner only** | No | No | No |
| **Project costs report and labor breakdown** | **Owner only** | No | No | No |
| Add project tech costs (project **Costs** tab) | Yes | Yes | No | No |
| **Card statements** (import and assign) | **Owner only** | No | No | No |
| Change roles, transfer ownership | **Owner only** | No | No | No |
| Invite, suspend, remove people | Yes | No | No | No |
| Approve timesheets (Pending approvals list) | Yes | See [Needs verification](#7-needs-verification) | No | No |
| Change company settings | Yes | View only | No (profile only) | No (profile only) |
| Workspaces: create, rename, change currency, delete | Yes | No | No | No |
| Integrations: connect Asana, inbound update keys | Yes | View status only | View status only | View status only |
| Request an integration | Yes | Yes | Yes | Yes |
| Subscription page | Yes | No | No | No |

Things to know:
- A **team lead** can manage their own team's members. Leading a team does not give access to other people's time, finances or company settings.
- Ownership changes only through **Transfer ownership**. A company can never be left without an owner.
- **Names:** everywhere a person appears, Flow Tracker shows their **Full name**. It shows the email only when no name is set. Each person sets their name under **Settings → General → Your profile**.

---

## 3. Feature guides

### 3.1 Access, sign-in, invitations and display names

**What it is:** Accounts, invitations to join a company, and the names shown for each person.
**Who can use it:** Everyone. Only Owners can invite people.
**Where to find it:** **Sign in**, **Create account** and **Forgot password?** on the sign-in page. Invitations are under **Team → People → Invite people**. Your name is under **Admin → Settings → General → Your profile**.

**Use cases**
- *Invite a new designer.* Go to **People** and click **Invite people**. Enter their email, pick a **Role**, **Employment type**, **Workspace access** and, if you want, **Teams (optional)**, then click **Create invitation**. You get a link to copy and send. They open the link, create an account or sign in, click **Accept invitation** and land on the Dashboard. They never see company setup.
- *Fix how your name appears.* Go to **Settings → General → Your profile**, enter your **Full name** and click **Save profile**. Your new name shows everywhere in the app.
- *Reset a forgotten password.* On the sign-in page click **Forgot password?**, enter your **Work email** and click **Send reset link**.

**Tips**
- Invitation links last 7 days. Flow Tracker does not email the invitation for you, so send the link yourself.
- If you open an invitation while signed in with a different email, you'll see **Wrong account**. Use **Sign out and use another account**.
- A full name needs at least 2 characters. A password needs at least 8.

### 3.2 Projects: Client and Internal sections, lead, sorting, GitHub link, changing type

**What it is:** The list of all projects, split into **Client** and **Internal** groups, with a lead, status, dates, health and an optional GitHub link.
**Who can use it:** Everyone sees the projects they're allowed to see. Owners and Managers edit the lead and GitHub link.
**Where to find it:** **Projects → All Projects**. The same Client and Internal groups appear in the Projects panel on the left.

**Use cases**
- *Set up a client project.* Click **New project** and choose **Blank project**. Fill in **Name**, set **Type** to Client, choose a **Client**, add a **Start date** and **Due date**, then click **Create project**. It appears under **Client**.
- *See who leads what.* Choose **Lead** in the sort options. Projects sort A–Z by lead, with projects that have no lead at the end. Flow Tracker remembers your choice. You can also sort by **Name**, **Status** or **Due date**.
- *Link the code repository.* Open the project, go to **Settings** and paste a link like `https://github.com/acme/website` into **GitHub repository**. A GitHub icon then shows in the project header and in the list row.
- *Turn a client project into an internal one.* In **Settings** change **Type** to Internal. Flow Tracker asks **Make this an internal project?**. Click **Make internal**, then save. The client is removed from the project.

**Tips**
- Every project is Client or Internal. A client project must have a client. An internal project cannot have one.
- Projects synced from Asana start as Internal unless they're linked to a client.
- You can collapse the Client and Internal groups and see a count for each. Flow Tracker remembers which groups you collapsed.
- Other filters: status, team, client, visibility, source and **Health**. Grouping options: **Group: Status**, **Group: Team**, **Group: Client**, **Group: Owner**.
- Project tabs: **Overview**, **Updates**, **List**, **Board** and **Members**. Project managers also get **Activity** and **Settings**. Owners and Managers also get **Costs**.
- Start dates are set by hand in project **Settings**.

Screenshot suggestion: the All Projects list with both Client and Internal groups expanded and sorted by Lead.

### 3.3 Client project health (green, yellow, red)

**What it is:** A health label on every active **client** project, made of a colour, an icon and text, with a tooltip that explains why.
**Who can use it:** Everyone who can see the project. Overrides can be set by the project lead, Owners and Managers.
**Where to find it:** The All Projects list (**Health** column and filter), the left panel, the project header, and **Client project health** on the Dashboard.

| Label (short form) | When it shows |
|---|---|
| **Overdue** (red) | The due date has passed and the project isn't completed |
| **Approaching late** / "Late soon" (yellow) | Not overdue, and either the due date is within 14 days, or 20% or more of the open tasks are overdue |
| **On track** (green) | Everything else |
| **No due date** (neutral) | The project has no due date |

Internal, completed and archived projects show no health label. Health is worked out fresh every time you look, so it stays correct as dates pass.

**Use cases**
- *Spot projects at risk.* On the Dashboard, the **Client project health** panel lists overdue and approaching-late projects with the reason, for example "3 of 10 open tasks overdue", plus the latest project update.
- *Correct a misleading status.* The client agreed a new launch date. Open the project and click **Set health**. Pick **On track**, enter a **Reason** such as "Client moved launch; new date agreed" and click **Save override**. The badge now shows a pencil and "Overridden".
- *Go back to the automatic status.* Click **Set health**, then **Remove override**.

**Tips:** An override needs a reason of up to 200 characters. You can't override to "No due date". The 14-day and 20% thresholds can be changed by the Owner (see [Settings](#5-settings-reference)).

### 3.4 Tasks

**What it is:** Work items inside a project, with status, priority, assignees, dates, an estimate, a description, tags, subtasks, comments, files and dependencies.
**Who can use it:** Anyone who can work on the project can create and edit tasks. Only project managers can delete them.
**Where to find it:** The project's **List** or **Board** tab, and **My Work → My Tasks**. Click a task's title to open its details.

**Use cases**
- *Rename quickly.* Click the pencil next to a task and type the new name. Press Enter to save or Escape to cancel. You'll see "Task renamed".
- *Plan dates.* In the row, click the due date to open a calendar. It also has **Start date**, **← Previous week**, **Next week →** and **Clear due date**. In task details you can set **Start date**, **Due date**, **Estimate (hours)** and **Description**.
- *Organise work.* Add sections with **New section** in project Settings, then move a task with the **Section** field. Use **Tags → Add tag**, or break work down under **Subtasks**.
- *Discuss and share files.* Open the **Comments** tab, write a comment (type @name to mention someone) and click **Comment**. Open **Files** and click **Attach file** to add a file. Under **Dependencies**, add "This task is blocked by…".

**Tips**
- Deleting a task also deletes its subtasks. Tracked time is kept.
- Estimates use steps of 0.25 hours.
- **My Tasks** shows tasks assigned to you, grouped by project. Filters: **Due today**, **Upcoming**, **Overdue**, **Completed**, plus a week filter.
- If you're added to a task by someone else, you get an email. Due-date reminder emails go out the day before and on the due date. Tasks imported from Asana don't send emails.

### 3.5 Time tracking

**What it is:** Timers, manual time, weekly timesheets, team time and approvals.
**Who can use it:** Everyone tracks their own time. Owners and Managers see **Team Time**.
**Where to find it:** The timer in the top bar, the timer button on each task, **My Work → My Time**, **Team → Team Time** and **Team → Timesheet Approvals**.

**Use cases**
- *Start your day.* In the top bar type in **What are you working on?** and click **Start**, or click the play button on a task ("Start timer on …"). Click **Stop** when you're done. You'll see "Time saved".
- *Switch tasks.* Start a timer on another task. Your previous timer stops and its time is saved automatically. You can only have **one running timer**, across every workspace in your company.
- *Add forgotten time.* In **My Time** click **Add time**. Pick the **Task or project** and **Date**, then enter a **Duration** (like `2h 30m` or `2.5`) or a **Start / end** time. Turn **Billable** on or off and click **Add time**.
- *Submit your week.* Open the **Timesheet** tab and check the **Week total**. Click **Submit timesheet**. The week shows **Awaiting approval** and is locked. If it's rejected, you'll see the reason and can fix it and click **Resubmit timesheet**.

**Approvals (Owners)**
- **Team Time → Approvals** shows a **Pending approvals** list with every submitted week, including older weeks, not just the week you're viewing. Click a row to review it, then click **Approve** or **Reject**. Rejecting needs a reason. An Owner can **Reopen** an approved week, which also needs a reason.

**Tips**
- Timers stop on their own after **6 hours**, and the entry is noted "Auto-stopped after 6 hours".
- A start and end time on the same day must have the end after the start.
- **Copy last week's rows** copies the tasks, not the hours.
- To export, click **Download**. Choose PDF, Excel (.xlsx), CSV or Google Sheets for any range up to one year, grouped by week, day or project. Team Time can export the whole team.
- Weeks that are submitted or approved can't be changed.

### 3.6 Dashboard

**What it is:** Your home page, showing your day, deadlines, health and recent updates.
**Who can use it:** Everyone. Team sections show only to people who can see others' time.
**Where to find it:** **Home → Dashboard**.

**Use cases**
- *See what's due.* **Upcoming deadlines** has an **Overdue** part (tasks due before today, up to 5) and an **Upcoming** part (due today or later, up to 6). Owners and Managers can switch between **Me** and **Team**.
- *Check on the team.* **Live timers** shows who is working now. **Team timesheet snapshot** shows each person as **Working**, **Idle**, **Time off** or **No time today**.
- *Watch client health and news.* **Client project health** gives counts that link to the filtered project list. **Recent updates** shows the newest project updates live.

**Tips:** When there's nothing to show, each panel explains why, for example "Nothing assigned to you right now". Upcoming time off can be added here with **Add time off**.

### 3.7 People Progress

**What it is:** Each person's projects grouped as **In progress**, **Upcoming** or **Finished**, plus monthly hours and team progress measures.
**Who can use it:** Owners and Managers see everyone (**People Progress**). Members see only themselves (**My Progress**).
**Where to find it:** **Team → People Progress** or **My Work → My Progress**.

How each project is grouped for a person:
- **Finished:** the project is completed, or all of that person's tasks on it are done.
- **In progress:** the person has open tasks or logged time on it, and the project has started.
- **Upcoming:** the project starts in the future, or the person's tasks or planned work there all start in the future.

**Use cases**
- *Monthly hours check.* Pick a month with **Previous month** or **Next month**. See **Month to date** and billable compared with non-billable hours, plus a **Last 6 months** trend.
- *Team health.* Look at **Tracked vs planned** (time tracked compared with Planner hours), **Task completion** and **On-time completion**, for each person and as a **Team total**.

**Tips:** Planned hours count only weekday Planner bookings. A dash means there is nothing to measure yet.

### 3.8 Planner

**What it is:** Schedule people onto projects for a date range with a number of hours per day.
**Who can use it:** Owners and Managers.
**Where to find it:** **Team → Planner**.

**Use cases**
- *Book a designer for two weeks.* Click **New assignment**. Choose the **Member**, **Project**, **Start**, **End** and **Hours / day** (for example 4), then click **Save**.
- *Check capacity.* Open the **Capacity** tab to see whether people are booked above their available hours.

**Rules:** Dates must be real calendar dates. The end can't be before the start. Hours per day must be more than 0 and at most 24. Deleting an assignment removes all its planned days. Tracked time is not affected.

### 3.9 Reports

**What it is:** Hour reports built from all logged time.
**Who can use it:** Owners and Managers see everyone. Members see **My reports** with only their own hours.
**Where to find it:** **Reports → Reports**.

Tabs: **By client**, **By member**, **Monthly**, **Billable**, **Task status**, **Utilization**.

**Use cases**
- *Hours for one client last quarter.* Set **From** and **To** and choose the **Client**. Open **By client** to see project-by-project totals, then click **CSV**.
- *The year month by month.* Open **Monthly** and choose **Year** (for example 2026), then switch between **By client** and **By member**. Each month has its own column.
- *Billing check.* Open **Billable** to compare billable and non-billable hours. Turn on **Approved time only** to count only approved timesheets.

**Tips**
- Other filters: **Project**, **Project type** (Client / Internal) and **Member**.
- Running timers aren't counted until they stop.
- Archived and deleted projects and clients are still included, so past totals keep adding up.
- The CSV always matches the numbers on screen.
- The Monthly tab uses the whole selected year and ignores From and To.

### 3.10 Project costs (Owner only)

**What it is:** The monthly cost of each project, combining labor and tech costs.
**Who can use it:** Only the Owner sees rates and the Costs report. Owners and Managers can add tech costs on a project.
**Where to find it:** **Finance → Project costs**. Monthly rates are set on a person's details under **Team → People**. Tech costs are on the project's **Costs** tab.

**How it's calculated**

> Monthly project cost = for each person (their monthly rate × the share of their time that month spent on this project) + the project's tech costs.

A person's share is their hours on the project that month divided by all the hours they tracked that month across the company. Someone with no tracked time that month adds no cost. Internal projects get costs too.

**Worked example (made up), March 2026**
- Dana's rate is 6,000 per month. She tracked 100 h: 50 h on Website Redesign, 30 h on Mobile App and 20 h on an internal project.
  - Website: 6,000 × 50/100 = **3,000**
  - Mobile: 6,000 × 30/100 = **1,800**
  - Internal: 6,000 × 20/100 = **1,200**
- Omar's rate is 4,500. He tracked 90 h, all on Website: 4,500 × 90/90 = **4,500**
- The Website project has a 500 hosting tech cost.
- **Website Redesign in March = 3,000 + 4,500 + 500 = 8,000** (labor 7,500, tech 500).

**Use cases**
- *Set a rate.* Open a person in **People**. Under **Monthly rate**, add the amount, **Currency** and **Effective from**, and optionally **Until (optional)**, then click **Add rate**. Rates keep their history, so a change applies from its start month.
- *Add a tech cost.* On the project's **Costs** tab click **Add tech cost**. Enter the **Month**, **Amount**, **Category**, **Vendor (optional)** and **Notes**.
- *Review the year.* In **Project costs** switch between **By project** and **By client**, and between **Total**, **Labor** and **Tech**. Choose the **Year**. Click a project to see each person's labor share. Export with **CSV**.

**Tips:** A rate must cover the whole month and use the workspace currency. Rates can't overlap. Tech costs need an expense category to exist first. Managers never see rates or labor costs.

### 3.11 Card statements (Owner only)

**What it is:** Import credit-card statements and assign each charge to clients or projects.
**Who can use it:** Owners only.
**Where to find it:** **Finance → Card statements** (tabs **Review**, **Import CSV**, **Rules**).

**Use cases**
- *Import a statement.* Open **Import CSV** and click **Choose a CSV file**. Match the columns to **Date**, **Description**, **Amount** and, if present, **Vendor / merchant** and **Currency**. Set the **Date format**, choose whether **Charges appear as** positive or negative amounts, and tick **First row is a header** if it applies. Then import.
- *Assign a charge.* In **Review → To assign**, click **Assign** on a charge. Choose a **Client or project** and a **Category**, and keep **Count as project tech cost** on to have it count in project costs.
- *Split a charge.* Click **Add split** and divide it by percentage across several clients or projects. The splits must add up to 100%.
- *Mark non-project spending.* Click **Non-project** or **Ignore**. Use **Back to review** to undo.

**Suggestions:** Tick **Remember for "…" (suggest next time)** or create rules on the **Rules** tab ("Vendor is" or "Description contains", with a priority). Matching charges then show a suggestion, which you confirm with **Accept suggestion** or **Accept all**. Rules only suggest. Nothing is assigned without you.

**Tips:** Files can be up to 5 MB and 5,000 rows. A charge already imported (same date, amount and description) is skipped, even if you import it again. **Unassign** deletes the expenses created from the charge and sends it back to review.

### 3.12 Expenses and invoices

**What it is:** Record costs and bill clients.
**Who can use it:** Owners and Managers.
**Where to find it:** **Finance → Expenses** and **Finance → Invoices**.

**Use cases**
- *Log an expense.* Click **Add expense**. Enter **Name**, **Amount**, **Date**, **Category**, **Paid by** and optionally **Projects** (use **Split equally** to share it across projects). Tick **Billable to client** and/or **Count as project cost**.
- *Create an invoice.* Click Create. Pick a **Client**, **Period start**, **Period end**, **Projects** and how to **Group items by**. Billable time from that period is added at each person's bill rate. Adjust **Tax %**, **Discount %** and **Notes**, then use **Mark as sent** and **Print / PDF**.
- *Record a payment.* In the invoice click **Record payment**. Its status changes to partially paid or paid.

**Validation rules (expenses):** Name required. Amount above zero. A valid date. A category and a payer chosen. Each project split between 0% and 100%, adding up to 100%. Invoiced expenses can't be deleted.
**Invoice statuses:** draft, sent, partially paid, paid, overdue, void.

### 3.13 Revenue and Splitwise

- **Revenue** (**Finance → Revenue**, Owners and Managers): add one-off payments, retainers, milestones or other income with **Add revenue**. Split it across projects and optionally share it with people by fixed shares or **By hours worked**. Invoice payments appear automatically.
- **Splitwise** (**Finance → Splitwise**, everyone): split shared expenses between people **Equally**, **By amount** or **By percentage**. See **Balances** and close debts with **Settle up** or **Record payment**.

### 3.14 Project updates

**What it is:** Short written updates on a project, with an optional health tag (**On track**, **At risk**, **Blocked**). They appear live.
**Who can use it:** Project members can post. Owners and Managers can post on any project they can see.
**Where to find it:** The project's **Updates** tab and **Recent updates** on the Dashboard.

**Use cases**
- *Post a weekly status.* In **Updates**, write in "What's the latest on this project?", pick a **Health tag** and click **Post update**. Everyone viewing the project or Dashboard sees it straight away, without refreshing.
- *Fix a typo.* Click **Edit** on your own update. Owners and Managers can also **Delete** any update.
- *Get updates from another dashboard (for example Jill's team dashboard).* That system sends each update to Flow Tracker's inbound address with a workspace key. Each message includes its own ID, the project (by project ID, exact project name or Mimas ID), an author name, the text, and optionally a tag and a time. Matched updates show on the project marked **External**.
- *Handle unknown projects.* Updates that don't match a project go to **Unmatched updates**, reached from the "unmatched" link on the Dashboard feed. Owners and Managers click **Assign** to pick a project, or **Dismiss** the update. Updates are never silently dropped.

**Duplicates:** If the sending system sends the same update ID again, it is recognised and nothing is duplicated.

**API keys (Owner):** Go to **Admin → Integrations → Inbound project updates**. Enter a **Key label** and click **Create key**. Copy it straight away, because it's shown only once. To rotate a key, create a new one, switch the sender over, then click **Revoke** on the old one. **Recent failures** lists rejected requests.

### 3.15 Integrations

**What it is:** Connect Asana and ask for new integrations.
**Who can use it:** Only Owners connect and manage. Everyone can see the status and submit requests.
**Where to find it:** **Admin → Integrations** (tabs **Providers**, **Sync activity**, **Conflicts**).

**Use cases**
- *Bring in Asana projects.* Click **Connect** and approve access in Asana. Then click **Choose projects**, pick the **Asana workspace** and projects, and click **Save selection**. Click **Run sync** whenever you need it.
- *Stop syncing.* Click **Disconnect**. Imported projects, tasks and tracked time stay in Flow Tracker.
- *Ask for another tool.* Click **Request an integration**, enter the **Integration name** and an optional note, and click **Submit request**.

**Tips:** The options **Send completions back to Asana** and **Create new projects in Asana** are off by default.

### 3.16 Mimas IDs

**What it is:** An optional ID that links a client or project to the same record in Mimas.
**Who can use it:** Anyone who can edit the client or project settings.
**Where to find it:** **Mimas ID** in a client's **Edit client** dialog, and in a project's **Settings** (it has its own **Save** button).
**Use case:** You add the Mimas ID to a project. An outside system can then send project updates that refer to that ID instead of the project name.
**Tips:** Up to 100 characters. It's shown in settings only.

### 3.17 Clients, People and Teams

- **Clients** (**Projects → Clients**, Owners and Managers): use **New client** to add **Name**, **Company**, **Email**, **Phone**, **Address** and **Notes**. Archiving keeps the client's projects and invoices and can be undone.
- **People** (**Team → People**): see each person's role, capacity, tracked hours and utilization. Owners can change the **Organization role**, **Suspend**, **Reactivate**, **Remove** someone, or **Transfer ownership** (you become a Manager).
- **Teams** (**Team → Teams**): use **New team** to create a group, add members as **Team member** or **Team lead**, and archive a team when it's no longer needed.

### 3.18 Settings, workspaces and profile

**Where to find it:** **Admin → Settings**. Tabs: **General**, **Time Tracking**, **Approvals**, **Features**, **Workspaces**. Members see only **Your profile**.
- *Separate a second business unit.* Go to **Workspaces → Add workspace** and give it a name, timezone, currency and week start. People with access to more than one workspace switch between them with the workspace picker in the top bar.
- *Close a workspace.* The Owner clicks **Delete**, chooses where to **Move everything to**, and types the workspace name to confirm. Everything in it moves across. You can't delete your only workspace.

---

## 4. Typical workflows

**A. Monday morning check-in (Owner)**
1. Open the **Dashboard**. Read **Client project health** and open any red or yellow project.
2. Read **Recent updates**, then clear the unmatched link if it shows one.
3. Go to **Team Time → Approvals** and work through **Pending approvals** from earlier weeks.
4. Check **People Progress** for last month's tracked hours compared with planned hours.

**B. Month-end reporting and costs (Owner)**
1. Go to **Card statements → Import CSV**. Import the card statement, then assign each charge or accept the suggestions.
2. Check that every person has a **Monthly rate** for the month.
3. Go to **Reports → Monthly** and choose the year. Export **CSV** by client and by member.
4. Go to **Finance → Project costs**. Review **Total**, **Labor** and **Tech**, open a project to see each person's share, and export **CSV**.

**C. Onboarding a new client project (Manager)**
1. Go to **Clients → New client**.
2. Go to **All Projects → New project**. Set **Type** to Client, pick the client, add dates and members.
3. In project **Settings**, set the **Project lead**, **GitHub repository** and **Mimas ID**.
4. Add sections and tasks, then book people in the **Planner**.

**D. A team member's day**
1. Open **My Tasks** and filter **Due today**.
2. Start the timer on the first task. Starting the next task switches the timer automatically.
3. Post a short update on the project's **Updates** tab.
4. On Friday, open **My Time → Timesheet**, check the week and click **Submit timesheet**.

**E. Posting and reviewing project updates**
1. Team members post updates with a health tag. External updates from other systems arrive live, marked **External**.
2. Owners and Managers watch the **Recent updates** feed and assign or dismiss anything in **Unmatched updates**.
3. Owners rotate the inbound key under **Integrations** when needed.

---

## 5. Settings reference

| Setting | Where | Controls | Default |
|---|---|---|---|
| Company name | General → Organization | Company display name | Set at signup |
| Full name | General → Your profile | Your name everywhere in the app | Set at signup |
| Password | General → Password | Change your password (minimum 8 characters) | — |
| Default tax % | General → Invoice defaults | Tax on new invoices | 0 |
| Payment terms (days) | General → Invoice defaults | Invoice due period | 14 |
| Round time to (minutes) | General → Invoice defaults | Rounding on invoices | No rounding |
| Warn when due within (days) | Time Tracking → Client project health (Owner) | "Approaching late" date window (1–90) | 14 |
| Warn when open tasks overdue (%) | same | "Approaching late" overdue-task share (1–100) | 20 |
| Allow tracking without a task | Time Tracking rules | Timers on a project with no task | On |
| Require an estimate before tracking | Time Tracking rules | Blocks tracking on tasks without an estimate | Off |
| Prevent tracking past the estimate | Time Tracking rules | Caps tracking at the estimate | Off |
| Max hours per day / per week | Time Tracking | Daily and weekly limits | 12 / 60 |
| Auto-stop timer after (hours) | Time Tracking | Timer limit setting (see Needs verification) | 10 |
| Normal day minimum / maximum (hours) | Time Tracking | Normal working day range | 7 / 9 |
| Require weekly timesheet approval | Approvals | Weekly submit and approve | On |
| Members can edit time within (days) | Approvals | Editing window for members | Blank (no limit) |
| Clients, Invoices, Expenses, Timecards, Time off, Planner | Features | Turns each area on or off | All on |
| Workspace name and currency | Workspaces | Name, and the currency for costs and reports (USD, EUR, GBP, CAD, AUD) | Currency USD for new companies |
| Week starts on | Add workspace | First day of the week | Monday |

---

## 6. FAQ and troubleshooting

1. **Why is my report empty?** Check the **From** and **To** dates and the filters. Members see only their own hours. Running timers count only once stopped. **Approved time only** hides anything not yet approved.
2. **Why can't my Manager see project costs?** Rates and costs are Owner-only by design. Managers can add tech costs but never see labor.
3. **I started a timer and my other one stopped. Is that time lost?** No. Only one timer can run at a time, and the earlier one is saved when the new one starts.
4. **My timer stopped by itself.** Timers stop automatically after 6 hours. Add any extra time with **Add time**.
5. **How does a manual health override work?** The lead, an Owner or a Manager clicks **Set health**, picks a status and gives a reason. It replaces the automatic status until someone clicks **Remove override**.
6. **Why does an internal project have no health label?** Health applies to active client projects only.
7. **I can't edit last week's time.** The week was submitted or approved. Ask an Owner to reject or reopen it.
8. **An external update didn't appear on the project.** Check **Unmatched updates**. The project name may not match exactly, or several projects may share that name.
9. **A card charge didn't import.** It was probably already imported. Charges with the same date, amount and description are skipped.
10. **Why do I see an email instead of a name?** That person hasn't set a **Full name** yet.

---

## 7. Needs verification

These parts exist in the code but couldn't be confirmed as working end to end, or they behave differently from what you might expect:

1. **Manager approvals:** some approval checks allow Managers to review Member timesheets, but the **Pending approvals** list and time-off approve buttons show only for Owners. The intended rule needs confirming.
2. **Auto-stop setting:** timers always stop at 6 hours, but **Settings** shows "Auto-stop timer after (hours)" with a default of 10. How the two relate needs checking.
3. **Assignment and due-date emails:** built, but not confirmed end to end. Reminders when the app is closed need an outside scheduler set up.
4. **File attachments:** upload and download are built but haven't been tested on the live site.
5. **Comment edit and delete:** the buttons show on all comments. Whether non-authors are blocked from using them needs checking.
6. **Invoice payments:** the payment amount isn't checked for negative values or overpayment.
7. **Planner edits:** the validation rules apply when creating an assignment. Editing an existing one may skip them.
8. **Member rates:** the screen suggests ending the current rate before adding a new one, but there's no "end" button. You delete the old rate and add a new one instead.
9. **Dashboard "Add time off":** it doesn't check that the end date is after the start date.
10. **Real-time deletes:** new and edited updates appear live, but a deleted update may stay visible until the page is refreshed.
11. **My Tasks details:** the **Section** field there has no choices to pick from.
12. **Signed-in screens:** none of the above has been confirmed by signing in as each role.
