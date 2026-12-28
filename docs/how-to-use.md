# DhabaPOS: How to Use

This guide explains each screen and task in the order you will need them. The flowcharts use Mermaid. They render on GitHub and in any Mermaid viewer.

## Shops and sign-in

Each shop has its own name and code. The code is the shop's web address, for example `/princedhaba`.

- Open the app, type the shop name or code, and choose Continue. Staff then sign in to that shop.
- The browser tab shows the shop's name and logo. Pages that are not a shop, such as the owner console, show "Super Dhaba App".
- Shop name, tagline, brand colour, logo, address and GSTIN are set in the shop's Settings tab (Admin only). The address and GSTIN print on the bill.
- The platform owner uses the Super Admin console at `/super`. There you create shops, edit their details, suspend a shop, export a CSV, or clear a shop's data. Clearing data needs the shop code typed in to confirm.
- Staff (Manager and Employee) are signed out after 12 hours with no activity. Admins stay signed in.
- Shop details are stored in the database, so a new app version does not overwrite them.

## 1. Login

Sign in with your email and password. There is no PIN.

```mermaid
flowchart TD
    A[Open the app] --> B[Enter email and password]
    B --> C{Details correct?}
    C -- No --> D[Error: Email or password is incorrect] --> B
    C -- Yes --> E[Open New Bill screen]
```

## 2. Setup order for a new shop

Do these in this order. Stock tracking only works after ingredients and recipes exist.

```mermaid
flowchart LR
    A[1. Menu: add categories] --> B[2. Menu: add dishes and drinks]
    B --> C[3. Inventory: add ingredients]
    C --> D[4. Inventory: set a recipe for each dish]
    D --> E[5. Inventory: Stock In for opening stock]
    E --> F[6. New Bill: start billing]
```

## 3. Add a menu category or item

Menu requires the Admin, Manager, or SuperAdmin role.

```mermaid
flowchart TD
    A[Open Menu] --> B{What to add?}
    B -- Category --> C[Enter category name] --> D[Save]
    B -- Dish or drink --> E[Enter name, category, price, tax %]
    E --> F[Save] --> G[Dish appears on New Bill]
    B -- Many items --> H[Import CSV] --> I[Check preview] --> J[Confirm import]
```

Dishes without a recipe are always available on the bill. They do not reduce stock.

## 4. Add an ingredient

Ingredients are the raw items the kitchen uses, such as rice, paneer, milk, or cold drink bottles. Add them in Inventory.

```mermaid
flowchart TD
    A[Open Inventory] --> B[Click Add Item]
    B --> C[Enter name]
    C --> D[Choose unit: g, kg, ml, l, piece, plate, bottle, and so on]
    D --> E[Set low-stock threshold and cost per unit]
    E --> F{Opening stock to add now?}
    F -- Yes --> G[Enter opening quantity] --> H[Save]
    F -- No --> H
    H --> I[Ingredient appears in the table with status]
```

Keep the unit the same as the one you buy in. A recipe can only use a unit from the same family. For example, grams can be used for paneer, but not millilitres.

## 5. Set a recipe for a dish

A recipe says how much of each ingredient one plate or glass uses. When a bill is saved, the app takes those amounts out of stock.

```mermaid
flowchart TD
    A[Open Inventory and scroll to Recipes] --> B[Choose a menu item]
    B --> C{Recipe exists?}
    C -- Yes --> D[Edit amounts]
    C -- No --> E[Click Add ingredient]
    D --> F[Pick ingredient, amount, and unit]
    E --> F
    F --> G{More ingredients?}
    G -- Yes --> F
    G -- No --> H[Save recipe]
    H --> I[Recipe saved]
```

Example: Paneer Butter Masala uses 150 g paneer, 30 ml cream, and 20 g butter. Selling 3 plates takes 450 g paneer out of stock.

## 6. Record stock: Stock In, Wastage, Physical Count

Use the Quick restock button or the adjust action on an ingredient row.

```mermaid
flowchart TD
    A[Inventory: choose an ingredient] --> B{What happened?}
    B -- Bought stock --> C[Stock In: enter quantity and cost] --> F[Save]
    B -- Spoiled, burnt, or lost --> D[Wastage: enter quantity and reason] --> F
    B -- Counted the shelf --> E[Physical Count: enter counted quantity and reason] --> F
    F --> G[Stock updated and the change is logged]
```

Rules to know:
- Stock In can also set the cost per unit. That cost is used for food cost and profit in Reports.
- Wastage needs a reason. In Reports its value is the lost quantity times the cost per unit.
- Physical Count needs a reason. It sets stock to the counted figure.
- Stock cannot go below zero. The app will block a change that would make it negative.
- Every change is recorded in the stock history. Old entries cannot be edited.

## 7. Create a bill (New Bill)

```mermaid
flowchart TD
    A[Open New Bill] --> B[Choose category or search]
    B --> C[Tap a dish to add it to the cart]
    C --> D[Change quantities with + and -]
    D --> E{More items?}
    E -- Yes --> B
    E -- No --> F[Choose dine-in or takeaway]
    F --> G{Dine-in?}
    G -- Yes --> H[Enter table label]
    G -- No --> I[Skip table]
    H --> J[Choose payment: cash, UPI, or card]
    I --> J
    J --> K{Deduct stock from kitchen?}
    K -- On --> L[Check stock badges]
    K -- Off --> M[Stock is not changed]
    L --> N[Click Generate and Print Bill]
    M --> N
    N --> O[Bill number is assigned and saved]
    O --> P[Receipt prints]
    P --> Q[Optional: Thermal print or WhatsApp]
```

What happens when you save a bill:
- The app works out prices and tax itself. The browser cannot change a price.
- Each bill gets the next number, starting from 1001.
- If stock is switched on, the recipe amounts are taken out in the same step. If any ingredient is short, the whole bill is rejected and nothing is saved. The message names the ingredient, for example: "Not enough paneer in stock. This bill needs 450 g, but only 300 g is left. Bill not saved."

The stock badge on each dish shows how many plates can still be made. A dish with no recipe shows "Always ready."

## 8. Find or cancel a bill (Orders)

```mermaid
flowchart TD
    A[Open Orders] --> B[Search by bill number or item]
    B --> C[Filter by date range or status]
    C --> D[Click a bill to see details]
    D --> E{Need to cancel?}
    E -- No --> F[Print again if needed]
    E -- Yes --> G{Role is SuperAdmin or Admin?}
    G -- No --> H[Ask an Admin to cancel]
    G -- Yes --> I[Enter cancel reason and confirm]
    I --> J[Bill marked cancelled]
    J --> K[Stock used by that bill is put back]
```

A cancelled bill stays in the list for the record. It does not count in the Dashboard totals.

## 9. Dashboard

```mermaid
flowchart TD
    A[Open Dashboard] --> B{Choose range}
    B --> C[Today]
    B --> D[Yesterday]
    B --> E[Last 7 days]
    C --> F[Read revenue, bills, stock alerts, payment mix]
    D --> F
    E --> F
    F --> G{Low or negative stock list?}
    G -- Shows items --> H[Go to Inventory and do Stock In]
    G -- Empty --> I[No action needed]
```

Revenue shows the change against the previous period. The hourly chart covers 8 AM to 11 PM.

## 10. Users and roles

Users requires SuperAdmin or Admin.

| Role | Can do |
|---|---|
| SuperAdmin | Everything, including cancelling bills and managing users |
| Admin | Everything SuperAdmin does, except changing the SuperAdmin |
| Manager | Menu, Inventory, New Bill, Orders, Dashboard, Reports |
| Employee | New Bill and viewing the bills they made |

```mermaid
flowchart TD
    A[Open Users] --> B{Add or change a user?}
    B -- Add --> C[Enter name, email, role] --> D[Save]
    B -- Change role --> E[Pick new role] --> D
    B -- Stop access --> F[Deactivate the user] --> G[User cannot sign in]
    D --> H[User signs in with the email and password given]
```

Users are deactivated rather than deleted, so old bills keep their cashier name.

## 11. Reports (Admin and Manager)

Reports shows the money side of the shop: food cost, profit per dish, wastage, and the daily cash count. Employees do not see this tab.

```mermaid
flowchart TD
    A[Open Reports] --> B{Choose period}
    B --> C[Today]
    B --> D[Last 7 days]
    B --> E[Last 30 days]
    C --> F[Read profit per dish, food cost and wastage]
    D --> F
    E --> F
    F --> G{Cash closed for today?}
    G -- No --> H[Count the cash in the drawer] --> I[Add a note if needed] --> J[Close cash]
    J --> K[Difference is saved]
    G -- Yes --> L[Nothing more to do]
```

Rules to know:
- Expected cash is the total of today's paid cash bills. Cancelled bills are not counted.
- Each day can be closed once. A negative difference means cash is short.
- Profit per plate is the price before tax minus food cost per plate. Food cost needs a recipe for the dish and a cost per unit for each ingredient.
- A dish with no recipe shows "No recipe" and is left out of the food cost percentage.

## Troubleshooting

- Bill says "not enough stock": top up the ingredient with Stock In, or switch off stock deduction for that sale.
- A dish shows "Always ready": it has no recipe. Add one in Inventory.
- Ingredient unit is missing from a recipe: pick the ingredient first. The unit list follows its family.
- Menu or bills do not show new data: refresh the page. Check that the Online badge shows in the header.
- Signed out after a break: staff are signed out after 12 hours with no activity. Sign in again.
- No Reports tab: only Admin and Manager can see Reports.
- Food cost shows "No recipe": add a recipe for that dish in Inventory.

## Before the first real day

- Check the shop name, tagline, address, and GSTIN in Settings. They are stored in the database, so deploys do not change them.
- Enter a cost per unit for each ingredient, so Reports can show food cost and profit.
- In Supabase, turn on leaked-password protection under Authentication settings.
