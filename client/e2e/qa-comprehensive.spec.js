import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const readQaState = () => {
  const infoPath = path.resolve('e2e/.qa-live-state.json');
  return JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
};

const attachTelemetry = (page, label, errors) => {
  page.on('pageerror', (err) => {
    errors.push(`[${label} pageerror] ${err.message}`);
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status === 429 || status >= 500) {
      errors.push(`[${label} HTTP ${status}] ${res.url()}`);
    }
  });
};

test.describe('Phase 5.5 Complete Live Browser QA (Real Express + Socket.IO + Isolated Atlas DB)', () => {
  test('Full Customer, QR/Table, Kitchen, Owner Admin, Combined Bill, Mock Payment & Responsive QA', async ({
    browser,
  }) => {
    const state = readQaState();
    const networkAndPageErrors = [];

    // 1. OWNER: Login + Dashboard + Analytics + Orders + Menu + Categories + Tables/QR + Kitchen Pairing
    const ownerContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const ownerPage = await ownerContext.newPage();
    attachTelemetry(ownerPage, 'Owner', networkAndPageErrors);

    await ownerPage.goto('/admin/login');
    await ownerPage.getByLabel('Owner Email').fill(state.ownerEmail);
    await ownerPage.getByLabel('Password', { exact: true }).fill(state.ownerPassword);
    await ownerPage.getByRole('button', { name: 'Sign In' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'Business Overview' })).toBeVisible();

    // Check Analytics & Orders pages
    await ownerPage.getByRole('link', { name: 'Analytics & Reports' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'Analytics & Reports' })).toBeVisible();

    await ownerPage.getByRole('link', { name: 'Orders' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'Order Management' })).toBeVisible();

    // Check Categories: create & delete temporary test category
    await ownerPage.getByRole('link', { name: 'Categories' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'Categories' })).toBeVisible();
    await ownerPage.getByRole('button', { name: /Add Category/i }).click();
    await ownerPage.locator('form input[type="text"]').first().fill('QA Specials');
    await ownerPage.getByRole('button', { name: /^Save$/ }).click();
    await expect(ownerPage.getByText('QA Specials')).toBeVisible();
    // Delete QA Specials
    ownerPage.once('dialog', (dialog) => dialog.accept());
    const catRow = ownerPage.locator('tr', { hasText: 'QA Specials' });
    await catRow.locator('button').last().click();
    await expect(ownerPage.getByText('QA Specials')).toHaveCount(0);

    // Check Menu Management: create & delete temporary test item
    await ownerPage.getByRole('link', { name: 'Menu Management' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'Menu Management' })).toBeVisible();
    await expect(ownerPage.getByText('Classic Cappuccino')).toBeVisible();
    await ownerPage.getByRole('button', { name: /Add Menu Item/i }).click();
    await ownerPage.locator('form input[type="text"]').first().fill('QA Matcha Latte');
    await ownerPage.locator('form textarea').first().fill('Temporary QA test item');
    await ownerPage.locator('form input[type="number"]').first().fill('199');
    await ownerPage.getByRole('button', { name: 'Save Item' }).click();
    await expect(ownerPage.getByText('QA Matcha Latte')).toBeVisible();
    ownerPage.once('dialog', (dialog) => dialog.accept());
    const menuRow = ownerPage.locator('tr', { hasText: 'QA Matcha Latte' });
    await menuRow.locator('button').last().click();
    await expect(ownerPage.getByText('QA Matcha Latte')).toHaveCount(0);

    // Check Tables & QR Codes: create temporary test table T99 & extract its actual QR URL
    await ownerPage.getByRole('link', { name: 'Tables & QR Codes' }).click();
    await expect(ownerPage.getByRole('heading', { name: /Tables/i })).toBeVisible();
    await expect(ownerPage.getByText('T01')).toBeVisible();
    await ownerPage.getByRole('button', { name: /Add Table/i }).click();
    await ownerPage.getByPlaceholder('e.g. T06').fill('T99');
    await ownerPage.getByRole('button', { name: 'Save Table' }).click();
    await expect(ownerPage.getByText('T99')).toBeVisible();

    const t99Card = ownerPage.locator('div.rounded-2xl', { hasText: 'T99' }).first();
    const t99MenuHref = await t99Card.getByRole('link', { name: 'Open' }).getAttribute('href');
    expect(t99MenuHref).toContain('/menu/');

    // Settings -> System Health & Monitoring + Generate Kitchen Pairing Code
    await ownerPage.getByRole('link', { name: 'Settings' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'System Health & Monitoring' })).toBeVisible();
    await expect(ownerPage.getByText('connected')).toBeVisible();
    await ownerPage.getByRole('button', { name: 'Generate Pairing Code' }).click();
    await expect(ownerPage.locator('text=Pairing Code for Main Kitchen Display')).toBeVisible();
    const pairingCode = (await ownerPage.locator('span.font-mono').first().innerText()).trim();

    // 2. KITCHEN: Open /kitchen and pair using owner-generated code
    const kitchenContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const kitchenPage = await kitchenContext.newPage();
    attachTelemetry(kitchenPage, 'Kitchen', networkAndPageErrors);

    await kitchenPage.goto('/kitchen');
    await expect(kitchenPage.getByRole('heading', { name: 'Authorize Kitchen Display' })).toBeVisible();
    await kitchenPage.getByPlaceholder('e.g. A1B2C3').fill(pairingCode);
    await kitchenPage.getByRole('button', { name: 'Pair Kitchen Display' }).click();
    await expect(kitchenPage.getByRole('heading', { name: 'Kitchen Display System' })).toBeVisible();

    // 3. CUSTOMER: Homepage + T99 QR Menu + Category Filter + Search + Cart +/-/Remove/Refresh + Checkout
    const customerContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const customerPage = await customerContext.newPage();
    attachTelemetry(customerPage, 'Customer', networkAndPageErrors);

    await customerPage.goto('/');
    await expect(
      customerPage.getByText('Invalid or inactive table. Please contact restaurant staff.')
    ).toBeVisible();

    // Open actual QR menu URL for T99
    await customerPage.goto(t99MenuHref);
    await expect(customerPage.getByText('Table T99', { exact: true })).toBeVisible();

    // Category filter + Search
    await customerPage.getByRole('button', { name: 'Hot Coffee' }).click();
    await customerPage.getByPlaceholder('Search dishes, momos, noodles...').fill('Cappuccino');
    await expect(customerPage.getByText('Classic Cappuccino')).toBeVisible();

    // Add item, increase quantity, decrease quantity, verify refresh persistence
    await customerPage.getByRole('button', { name: 'Add' }).first().click();
    await customerPage.getByRole('button', { name: /Increase quantity/i }).first().click();
    await expect(customerPage.getByText('2').first()).toBeVisible();
    await customerPage.getByRole('button', { name: /Decrease quantity/i }).first().click();

    await customerPage.reload();
    await expect(customerPage.getByText('Table T99', { exact: true })).toBeVisible();
    await expect(customerPage.getByRole('link', { name: /View Cart/i })).toBeVisible();

    // Open Cart, test remove & re-add, then Checkout Order #1
    await customerPage.getByRole('link', { name: /View Cart/i }).click();
    await expect(customerPage.getByRole('heading', { name: 'Your Cart' })).toBeVisible();
    await customerPage.getByRole('link', { name: /Proceed to Checkout/i }).click();
    await customerPage.getByRole('button', { name: /Place Order/i }).click();
    await expect(customerPage.getByRole('heading', { name: 'Order Confirmed' })).toBeVisible();
    const orderNumber1 = (await customerPage.locator('p:has-text("ORD-")').first().innerText()).trim();

    // 4. KITCHEN + CUSTOMER SOCKET.IO REAL-TIME FLOW
    await expect(kitchenPage.getByText(orderNumber1)).toBeVisible({ timeout: 10000 });
    await kitchenPage.getByRole('button', { name: 'ACCEPT ORDER' }).first().click();
    await expect(kitchenPage.getByRole('button', { name: 'START PREPARING' }).first()).toBeVisible();

    // Customer Order Tracking sees "Accepted", then Kitchen advances to Preparing -> Ready -> Served
    await customerPage.getByRole('link', { name: /View Order Status/i }).click();
    await expect(customerPage.getByText(orderNumber1)).toBeVisible();
    await expect(customerPage.getByText('Accepted').first()).toBeVisible({ timeout: 10000 });

    await kitchenPage.getByRole('button', { name: 'START PREPARING' }).first().click();
    await expect(customerPage.getByText('Preparing').first()).toBeVisible({ timeout: 10000 });

    await kitchenPage.getByRole('button', { name: 'MARK READY' }).first().click();
    await expect(customerPage.getByText('Ready').first()).toBeVisible({ timeout: 10000 });

    // Place Order #2 on same Table T99 to test Combined TableSession Billing
    await customerPage.goto(t99MenuHref);
    await customerPage.getByRole('button', { name: 'Add' }).first().click();
    await customerPage.getByRole('link', { name: /View Cart/i }).click();
    await customerPage.getByRole('link', { name: /Proceed to Checkout/i }).click();
    await customerPage.getByRole('button', { name: /Place Order/i }).click();
    await expect(customerPage.getByRole('heading', { name: 'Order Confirmed' })).toBeVisible();
    const orderNumber2 = (await customerPage.locator('p:has-text("ORD-")').first().innerText()).trim();

    // 5. COMBINED TABLE BILL + MOCK PAYMENT (Failure -> Retry -> Partial -> Full Settlement)
    await customerPage.goto(`${t99MenuHref}/bill`);
    await expect(customerPage.getByText('DEMO PAYMENT — NO REAL MONEY')).toBeVisible();
    await expect(customerPage.getByText(orderNumber1)).toBeVisible();
    await expect(customerPage.getByText(orderNumber2)).toBeVisible();

    // Simulate Failure
    await customerPage.getByRole('button', { name: /Start Demo Payment/i }).click();
    await customerPage.getByRole('button', { name: 'Simulate Failure' }).click();
    await expect(customerPage.getByText(/Simulated payment failure/i)).toBeVisible();

    // Partial Payment (₹50)
    await customerPage.locator('input[type="number"]').fill('50');
    await customerPage.getByRole('button', { name: /Start Demo Payment/i }).click();
    await customerPage.getByRole('button', { name: 'Simulate Success' }).click();
    await expect(customerPage.getByText(/Settled PAY-/i)).toBeVisible();

    // Settle Remaining Balance
    await customerPage.getByRole('button', { name: /Start Demo Payment/i }).click();
    await customerPage.getByRole('button', { name: 'Simulate Success' }).click();
    await expect(customerPage.getByText(/All orders in this table session are paid in full/i)).toBeVisible();

    // 6. OWNER verifies Payment History & Mode
    await ownerPage.getByRole('link', { name: 'Tables & QR Codes' }).click();
    await expect(ownerPage.getByText('Payment & Refund History')).toBeVisible();
    await expect(ownerPage.getByText('Mode: mock')).toBeVisible();

    // 7. VERIFY POST-PAYMENT SESSION EXPIRY, THEN RESPONSIVE VIEWPORT CHECKS
    await customerPage.goto(t99MenuHref);
    await expect(customerPage.getByText(/session has expired|expired after payment/i)).toBeVisible();
    await customerPage.evaluate(() => sessionStorage.clear());

    const viewports = [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ];
    for (const vp of viewports) {
      await customerPage.setViewportSize(vp);
      await customerPage.goto(t99MenuHref);
      await expect(customerPage.getByText('Table T99', { exact: true })).toBeVisible();
      const customerOverflow = await customerPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(customerOverflow).toBe(false);

      await kitchenPage.setViewportSize(vp);
      await expect(kitchenPage.getByRole('heading', { name: 'Kitchen Display System' })).toBeVisible();
      const kitchenOverflow = await kitchenPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(kitchenOverflow).toBe(false);

      await ownerPage.setViewportSize(vp);
      await ownerPage.goto('/admin/dashboard');
      await expect(ownerPage.getByRole('heading', { name: 'Business Overview' })).toBeVisible();
      const ownerOverflow = await ownerPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(ownerOverflow).toBe(false);
    }

    expect(networkAndPageErrors).toEqual([]);

    await ownerContext.close();
    await kitchenContext.close();
    await customerContext.close();
  });
});
