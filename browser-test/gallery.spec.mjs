import { test, expect } from '@playwright/test';
test('renders curved roof material and opaque glass, updates color and condition',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|WebGL/.test(m.text()))errors.push(m.text())});
 await page.goto('/materials');const status=page.locator('#status');await expect(status).toContainText('tiled material');const canvas=page.locator('canvas');await expect(canvas).toBeVisible();
 await page.screenshot({path:'test-results/studio-material-generator.png',fullPage:true});const first=await canvas.screenshot({path:'test-results/roof-double-pan.png'});expect(first.length).toBeGreaterThan(5000);
 await page.locator('#preset').selectOption('roof-single-pan');await expect(status).toHaveAttribute('data-preset','roof-single-pan');
 await page.locator('#condition').press('Home');await expect(page.locator('#condition-value')).toHaveText('0%');await expect(status).toHaveAttribute('data-condition','0');
 const roof=await canvas.screenshot({path:'test-results/roof-worn-single-pan.png'});expect(roof.equals(first)).toBe(false);
 await page.locator('#category').selectOption('glass');await expect(status).toHaveAttribute('data-preset','glass-neutral');await expect(status).toContainText('opaque reflection');
 const glass=await canvas.screenshot({path:'test-results/glass-opaque.png'});expect(glass.length).toBeGreaterThan(3000);expect(glass.equals(roof)).toBe(false);
 expect(errors).toEqual([]);
});
