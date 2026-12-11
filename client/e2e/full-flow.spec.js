import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const readE2eState = () => {
  const infoPath = path.resolve('e2e/.e2e-state.json');
  return JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
};

test.describe('Phase 5 Full-Stack E2E (Customer + Owner + Kitchen + Socket.IO + Mock Payment)', () => {
  test('Complete Customer -> Kitchen -> Owner -> Mock Payment workflow', async ({ browser }) => {
    const state = readE2eState();

    // 1. OWNER: Login, verify dashboard, and generate Kitchen pairing code
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();

    await ownerPage.goto('/admin/login');
    await ownerPage.getByLabel('Owner Email').fill(state.ownerEmail);
    await ownerPage.getByLabel('Password', { exact: true }).fill(state.ownerPassword);
    await ownerPage.getByRole('button', { name: 'Sign In' }).click();

    await expect(ownerPage.getByRole('heading', { name: 'Business Overview' })).toBeVisible();

    // Navigate to Settings and generate Kitchen pairing code
    await ownerPage.getByRole('link', { name: 'Settings' }).click();
    await expect(ownerPage.getByRole('heading', { name: 'System Health & Monitoring' })).toBeVisible();
    await ownerPage.getByRole('button', { name: 'Generate Pairing Code' }).click();

    const codeBanner = ownerPage.locator('text=Pairing Code for Main Kitchen Display');
    await expect(codeBanner).toBeVisible();
    const pairingCode = (await ownerPage.locator('span.font-mono').first().innerText()).trim();

    // 2. KITCHEN: Open /kitchen in an isolated context and pair with code
    const kitchenContext = await browser.newContext();
    const kitchenPage = await kitchenContext.newPage();
    await kitchenPage.goto('/kitchen');
    await expect(kitchenPage.getByRole('heading', { name: 'Authorize Kitchen Display' })).toBeVisible();
    await kitchenPage.getByPlaceholder('e.g. A1B2C3').fill(pairingCode);
    await kitchenPage.getByRole('button', { name: 'Pair Kitchen Display' }).click();
    await expect(kitchenPage.getByRole('heading', { name: 'Kitchen Display System' })).toBeVisible();

    // 3. CUSTOMER: Open Table T01 menu, search, add to cart, checkout
    const customerContext = await browser.newContext();
    const customerPage = await customerContext.newPage();
    await customerPage.goto(`/menu/${state.tableT01Token}`);

    await expect(customerPage.getByText('Table T01', { exact: true })).toBeVisible();
    await customerPage.getByPlaceholder('Search dishes, momos, noodles...').fill('Cappuccino');
    await expect(customerPage.getByText('Classic Cappuccino')).toBeVisible();

    await customerPage.getByRole('button', { name: 'Add' }).first().click();
    await customerPage.getByRole('link', { name: /View Cart/i }).click();
    await expect(customerPage.getByRole('heading', { name: 'Your Cart' })).toBeVisible();

    await customerPage.getByRole('link', { name: /Proceed to Checkout/i }).click();
    await customerPage.getByRole('button', { name: /Place Order/i }).click();

    await expect(customerPage.getByRole('heading', { name: 'Order Confirmed' })).toBeVisible();
    const orderNumber = (await customerPage.locator('p:has-text("ORD-")').first().innerText()).trim();

    // 4. KITCHEN receives order in real time and advances status -> Accepted -> Preparing
    await expect(kitchenPage.getByText(orderNumber)).toBeVisible({ timeout: 10000 });
    await kitchenPage.getByRole('button', { name: 'ACCEPT ORDER' }).first().click();
    await expect(kitchenPage.getByRole('button', { name: 'START PREPARING' }).first()).toBeVisible();

    // 5. CUSTOMER tracking page shows real-time "Accepted" status
    await customerPage.getByRole('link', { name: /View Order Status/i }).click();
    await expect(customerPage.getByText(orderNumber)).toBeVisible();
    await expect(customerPage.getByText('Accepted').first()).toBeVisible();

    // 6. CUSTOMER views Combined Table Bill and tests Mock Failure -> Retry -> Success
    await customerPage.goto(`/menu/${state.tableT01Token}/bill`);
    await expect(customerPage.getByText('DEMO PAYMENT — NO REAL MONEY')).toBeVisible();

    // Simulate Failed Payment
    await customerPage.getByRole('button', { name: /Start Demo Payment/i }).click();
    await customerPage.getByRole('button', { name: 'Simulate Failure' }).click();
    await expect(customerPage.getByText(/Simulated payment failure/i)).toBeVisible();

    // Retry & Simulate Success
    await customerPage.getByRole('button', { name: /Start Demo Payment/i }).click();
    await customerPage.getByRole('button', { name: 'Simulate Success' }).click();
    await expect(customerPage.getByText(/All orders in this table session are paid in full/i)).toBeVisible();

    // 7. OWNER verifies payment appears in Admin Tables & Payments
    await ownerPage.getByRole('link', { name: 'Tables & QR Codes' }).click();
    await expect(ownerPage.getByText('Payment & Refund History')).toBeVisible();
    await expect(ownerPage.getByText('Mode: mock')).toBeVisible();

    await ownerContext.close();
    await kitchenContext.close();
    await customerContext.close();
  });
});
