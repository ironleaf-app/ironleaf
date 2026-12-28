// SPDX-License-Identifier: AGPL-3.0-or-later
// One example of every figure, as it is written in a note: what the gallery shows, what a new one starts from, and what
// the checks draw. The library service in them is made up.

import type { FigureKind } from './spec';

export const FIGURE_SAMPLES: Record<FigureKind, string> = {
  numbers: `title: Visits are back above where they were
mark: Visits this year

| Number | What it is | Notes |
| --- | --- | --- |
| 412k | Visits this year | Up 18% |
| 96% | Loans back on time | Target 95% |
| $1.9m | Spent of $2.1m |  |
| 6 | Branches open |  |`,
  bars: `title: Harbour Street lends the most
unit: k

| Branch | Loans |
| --- | --- |
| Harbour Street | 148 |
| Eastgate | 112 |
| Millbrook | 87 |
| Station Road | 64 |
| Northfield | 51 |
| Orchard Lane | 29 |`,
  columns: `title: The autumn term is the busiest

| Quarter | Loans | Renewals |
| --- | --- | --- |
| Q1 2026 | 118 | 41 |
| Q2 2026 | 104 | 38 |
| Q3 2026 | 131 | 47 |
| Q4 2026 | 152 | 58 |`,
  stacked: `title: Digital loans now make up a third

| Year | Books | Digital | Audio |
| --- | --- | --- | --- |
| 2023 | 310 | 62 | 28 |
| 2024 | 298 | 96 | 34 |
| 2025 | 287 | 138 | 39 |
| 2026 | 279 | 181 | 47 |`,
  share: `title: Most of the budget is people

| Where it goes | Share |
| --- | --- |
| People | 58% |
| Buildings | 21% |
| Books and digital | 14% |
| Systems | 7% |`,
  line: `title: Digital passed the counter in June
unit: k

| Month | Digital | Counter |
| --- | --- | --- |
| Jan | 21 | 34 |
| Feb | 23 | 33 |
| Mar | 25 | 33 |
| Apr | 26 | 31 |
| May | 29 | 30 |
| Jun | 31 | 29 |
| Jul | 34 | 28 |
| Aug | 35 | 27 |`,
  area: `title: Visits climbed all year
unit: k

| Month | Visits |
| --- | --- |
| Jan | 24 |
| Mar | 28 |
| May | 33 |
| Jul | 37 |
| Sep | 41 |
| Nov | 46 |`,
  slope: `title: Two branches fell while the rest grew

| Branch | 2025 | 2026 |
| --- | --- | --- |
| Harbour Street | 121 | 148 |
| Eastgate | 96 | 112 |
| Millbrook | 92 | 87 |
| Station Road | 49 | 64 |
| Northfield | 58 | 51 |`,
  gap: `title: Members wait longest at Eastgate
unit: min

| Branch | Quiet hours | Busy hours |
| --- | --- | --- |
| Eastgate | 3 | 14 |
| Harbour Street | 4 | 11 |
| Millbrook | 2 | 7 |
| Station Road | 2 | 5 |`,
  variance: `title: Buildings ran over, everything else came in under

| Budget line | Actual | Plan |
| --- | --- | --- |
| People | $1,102k | $1,140k |
| Buildings | $431k | $390k |
| Books and digital | $254k | $262k |
| Systems | $133k | $150k |`,
  waterfall: `title: Savings paid for the new system

| Step | Amount |
| --- | --- |
| 2026 budget | $2,100k |
| Pay rise | $64k |
| New system | $120k |
| Fewer leases | -$148k |
| Shared print | -$52k |
| Total 2027 | $2,084k |`,
  pareto: `title: Two causes make most of the calls

| Cause | Calls |
| --- | --- |
| Forgotten PIN | 412 |
| App sign-in | 288 |
| Printer | 96 |
| Wi-Fi | 74 |
| Lost card | 41 |
| Other | 22 |`,
  spread: `title: Most visits are under half an hour

| Length | Visits |
| --- | --- |
| Under 10 min | 84 |
| 10-20 min | 141 |
| 20-30 min | 118 |
| 30-45 min | 62 |
| 45-60 min | 37 |
| Over 60 min | 21 |`,
  scatter: `title: Longer hours bring more visits

| Branch | Hours a week | Visits a day |
| --- | --- | --- |
| Harbour Street | 58 | 410 |
| Eastgate | 52 | 335 |
| Millbrook | 44 | 240 |
| Station Road | 40 | 215 |
| Northfield | 32 | 150 |
| Orchard Lane | 24 | 95 |
| Westway | 47 | 205 |`,
  heat: `title: Saturday mornings need another pair of hands

| Day | 9am | 11am | 1pm | 3pm | 5pm |
| --- | --- | --- | --- | --- | --- |
| Monday | 12 | 24 | 31 | 42 | 28 |
| Tuesday | 14 | 22 | 29 | 38 | 30 |
| Wednesday | 16 | 27 | 33 | 47 | 35 |
| Thursday | 13 | 25 | 30 | 44 | 39 |
| Friday | 11 | 21 | 26 | 33 | 18 |
| Saturday | 38 | 64 | 57 | 41 | 12 |`,
  target: `title: Three of four promises are kept

| Promise | Actual | Target |
| --- | --- | --- |
| Loans back on time | 96% | 95% |
| Members who would recommend us | 81% | 75% |
| Events filled | 88% | 80% |
| Repair time | 9 | 5 |`,
  tiles: `title: Fiction and children are half the shelves

| Subject | Books |
| --- | --- |
| Fiction | 41,200 |
| Children | 33,800 |
| History | 18,400 |
| Science | 14,900 |
| Travel | 11,300 |
| Art | 9,600 |
| Cooking | 7,100 |
| Local | 4,800 |`,
  funnel: `title: Most who start joining finish

| Stage | People |
| --- | --- |
| Opened the form | 2,400 |
| Gave an address | 1,870 |
| Chose a branch | 1,690 |
| Joined | 1,540 |`,
  small: `title: Every branch grew but one

| Month | Harbour Street | Eastgate | Millbrook | Northfield |
| --- | --- | --- | --- | --- |
| Jan | 98 | 74 | 66 | 48 |
| Mar | 104 | 79 | 68 | 46 |
| May | 113 | 88 | 71 | 43 |
| Jul | 121 | 94 | 77 | 41 |
| Sep | 134 | 103 | 82 | 38 |
| Nov | 148 | 112 | 87 | 36 |`,
  scorecard: `title: One promise needs work

| Measure | Now | Target | Status | Notes |
| --- | --- | --- | --- | --- |
| Loans back on time | 96% | 95% | On track | Reminders by text since May |
| Website up | 99.97% | 99.9% | On track |  |
| Answer a question | 6 h | 8 h | On track | Two more people on the desk |
| Mend a broken PC | 9 days | 5 days | Off track | Waiting on parts |
| Events filled | 78% | 80% | At risk | Rain in August |`,
  gantt: `title: Every branch is moved before the lease ends
today: 2027-03-10

| Work | Start | End | Who | Part | Done |
| --- | --- | --- | --- | --- | --- |
| Survey the cabling | 2027-02-01 | 2027-02-12 | Priya | Prepare | 100% |
| Order switches and links | 2027-02-08 | 2027-03-05 | Tom | Prepare | 100% |
| Harbour Street and Eastgate | 2027-03-08 | 2027-03-26 | Priya | Move | 30% |
| Millbrook and Station Road | 2027-03-29 | 2027-04-16 | Priya | Move |  |
| Northfield and Orchard Lane | 2027-04-19 | 2027-04-30 | Sam | Move |  |
| Old network off | 2027-05-07 |  | Tom | Close |  |
| Hand over to the service desk | 2027-05-10 | 2027-05-21 | Lena | Close |  |`,
  timeline: `title: Eight months from approval to the last branch
mark: Pilot opens

| When | What | Notes |
| --- | --- | --- |
| Oct 2026 | Budget approved | Council vote, 7 to 2 |
| Dec 2026 | Supplier chosen | Three bids |
| Mar 2027 | Pilot opens | Harbour Street |
| Apr 2027 | Four more branches |  |
| May 2027 | Old network off | Before the lease ends |`,
  roadmap: `title: Fix the basics, then open up the building

| What | When | Part | Notes |
| --- | --- | --- | --- |
| New network in six branches | Now | Systems | Until May |
| One sign-in for everything | Now | Systems |  |
| Doors open with a member card | Next | Buildings | Two branches first |
| Book a room online | Next | Members |  |
| Open until midnight | Later | Buildings | Needs card doors |
| Lend tools and instruments | Later | Members |  |`,
  board: `title: Two things are waiting on other people

| What | Status | Who |
| --- | --- | --- |
| Write the outage notice | To do | Lena |
| Print new door signs | To do | Sam |
| Test the booking screens | Doing | Priya |
| Move Harbour Street | Doing | Priya |
| Link for Orchard Lane | Waiting | Tom |
| Approval for the lift | Waiting | Lena |
| Order switches | Done | Tom |
| Survey the cabling | Done | Priya |`,
  steps: `title: Moving one branch takes four evenings

| Step | Notes |
| --- | --- |
| Survey | Count points, photograph the cabinet, note what is odd |
| Build | Set up the switch and test it on the bench |
| Swap | After closing, one evening, with the old switch left in place |
| Check | Every printer, PC and door reader before opening |`,
  risks: `title: The link at Orchard Lane is the one to watch

| Risk | Likelihood | Impact | Response |
| --- | --- | --- | --- |
| The new link is late | 4 | 4 | Mobile router ready |
| A cabinet has no room | 3 | 2 | Survey first |
| Door readers stop | 2 | 5 | Keys on site on the night |
| Staff are not ready | 3 | 3 | Two short sessions a branch |
| Old switch fails early | 1 | 4 | One spare kept |`,
  raci: `title: One person answers for each part

| Work | Tom | Priya | Lena | Council |
| --- | --- | --- | --- | --- |
| Choose the supplier | R | C | C | A |
| Survey each branch | A | R | I |  |
| Move the network | A | R | C | I |
| Tell the members | C | I | A, R | I |
| Hand over | R | C | A | I |`,
  decision: `title: Fibre with a mobile spare wins

| What matters | Weight | Fibre only | Fibre and mobile | Mobile only |
| --- | --- | --- | --- | --- |
| Stays up | 40% | 3 | 5 | 2 |
| Cost over five years | 30% | 4 | 3 | 4 |
| Quick to fit | 20% | 2 | 3 | 5 |
| Easy to look after | 10% | 4 | 3 | 4 |`,
  compare: `title: Only one does all of it
mark: Shelfmark

| What | Shelfmark | Loanbook | Paper |
| --- | --- | --- | --- |
| Works without internet | Yes | No | Yes |
| Room booking | Yes | Yes | No |
| Text reminders | Yes | Partial | No |
| Runs on our own computers | Yes | No | Yes |
| Cost a year | $18k | $31k | $4k |`,
  quadrant: `title: Card doors are worth doing first
axes: Easy, Hard, Little gained, Much gained
corners: Do first, Plan, Fill in, Leave

| Idea | Hard | Gained |
| --- | --- | --- |
| Card doors | 3 | 9 |
| Room booking | 2 | 7 |
| Tool library | 6 | 6 |
| Midnight opening | 8 | 8 |
| New signs | 1 | 3 |
| Cafe | 9 | 4 |`,
  flow: `title: A lost card is replaced on the spot

Start -> Look up the member
Look up the member -> Found?
Found? -> Ask for proof of address: No
Ask for proof of address -> Look up the member
Found? -> Block the old card: Yes
Block the old card -> Print a new card
Print a new card -> Any loans out?
Any loans out? -> Move them to the new card: Yes
Any loans out? -> Done: No
Move them to the new card -> Done`,
  lanes: `title: An order passes through three pairs of hands

Member: Ask for a book, Collect it
Desk: On the shelf?, Send the order, Text the member
Supplier: Pack and ship

Ask for a book -> On the shelf?
On the shelf? -> Text the member: Yes
On the shelf? -> Send the order: No
Send the order -> Pack and ship
Pack and ship -> Text the member
Text the member -> Collect it`,
  network: `title: Every branch reaches the core two ways

Outside: Internet, Mobile network
Edge: Firewall A (active), Firewall B (standby)
Core: Core switch, Sign-in server
Branches: Harbour Street, Eastgate, Four smaller branches
Services: Loans database, Booking, Backup storage

Internet -> Firewall A: 1 Gbps
Mobile network --> Firewall B: spare
Firewall A -> Core switch: 10 Gbps
Firewall B --> Core switch
Firewall A -> Firewall B
Core switch -> Harbour Street
Core switch -> Eastgate
Core switch -> Four smaller branches
Harbour Street -> Loans database
Eastgate -> Booking
Loans database --> Backup storage: nightly`,
  sequence: `title: A loan is recorded even when the link is down

Desk -> Local server: Lend book 8841
Local server -> Local server: Write it down
Local server --> Desk: Done, 21 days
Local server -> Main server: Send when connected
Main server -> Loans database: Save
Main server --> Local server: Received`,
  layers: `title: Six layers, and we run the lower four

People: Members, Desk staff, Council
Apps: Catalogue, Booking, Loans
Shared services: Sign-in, Messages, Search
Data: Loans database, Member records
Network: Core switch, Branch switches, Wi-Fi
Buildings: Cabinets, Power, Cooling`,
  tree: `title: Forty people in three teams

- Head of libraries
  - Branches (28 people)
    - Harbour Street
    - Eastgate
    - Four smaller
  - Systems (5 people)
    - Network
    - Service desk
  - Collections (7 people)
    - Buying
    - Digital`,
  cycle: `title: Each branch teaches the next one
sub: Three weeks a branch

| Step | Notes |
| --- | --- |
| Plan | From the survey |
| Move | One evening |
| Check | Next morning |
| Learn | Change the list |`,
  sankey: `title: Half of every dollar reaches the shelves
unit: k

Council -> Libraries: 1640
Grants -> Libraries: 310
Fines and hire -> Libraries: 150
Libraries -> People: 1100
Libraries -> Books: 620
Libraries -> Buildings: 380`,
  rack: `title: The new cabinet has room to grow
scale: 24

| Unit | Device | Type | Notes |
| --- | --- | --- | --- |
| 1-2 | Battery | Power | 40 minutes |
| 4-5 | Loans server | Servers | Two disks spare |
| 6-7 | Backup server | Servers |  |
| 12 | Core switch A | Network | 48 ports, 31 used |
| 13 | Core switch B | Network |  |
| 15 | Firewall A | Network | Active |
| 16 | Firewall B | Network | Standby |
| 20 | Fibre panel | Cabling | 12 of 24 used |
| 22 | Copper panel | Cabling |  |`,
};
