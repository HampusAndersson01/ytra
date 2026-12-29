import { test, expect } from '@playwright/test';
test('renders curved roof material and opaque glass, updates color and condition',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|WebGL/.test(m.text()))errors.push(m.text())});
 await page.goto('/materials');const status=page.locator('#status');await expect(status).toContainText('tiled material');const canvas=page.locator('#viewport canvas');await expect(canvas).toBeVisible();
 await page.screenshot({path:'test-results/studio-material-generator.png',fullPage:true});const first=await canvas.screenshot({path:'test-results/roof-double-pan.png'});expect(first.length).toBeGreaterThan(5000);
 await page.locator('#preset').selectOption('roof-single-pan');await expect(status).toHaveAttribute('data-preset','roof-single-pan');
 await page.locator('#condition').press('Home');await expect(page.locator('#condition-value')).toHaveText('0%');await expect(status).toHaveAttribute('data-condition','0');
 const roof=await canvas.screenshot({path:'test-results/roof-worn-single-pan.png'});expect(roof.equals(first)).toBe(false);
 await page.locator('#category').selectOption('glass');await expect(status).toHaveAttribute('data-preset','glass-neutral');await expect(status).toContainText('opaque reflection');
 const glass=await canvas.screenshot({path:'test-results/glass-opaque.png'});expect(glass.length).toBeGreaterThan(3000);expect(glass.equals(roof)).toBe(false);
 expect(errors).toEqual([]);
});

test('material workbench tabs, texture map preview and physical parameters remain functional',async({page})=>{
 await page.goto('/materials');const status=page.locator('#status');await expect(status).toContainText('tiled material');
 await page.locator('#roughness').fill('.42');const parsed=()=>page.locator('#material-json').inputValue().then(JSON.parse);
 await expect.poll(async()=>(await parsed()).roughness).toBe(.42);
 await page.getByRole('tab',{name:'Tiling'}).click();await page.locator('#tile-width').fill('1.5');await expect.poll(async()=>(await parsed()).tileSize[0]).toBe(1.5);
 await page.getByRole('tab',{name:'Maps'}).click();await page.locator('#map-channel').selectOption('normal');await expect(page.locator('#map-preview')).toBeVisible();
 expect(await page.locator('#map-preview').evaluate(c=>c.width)).toBeGreaterThan(0);
 await page.locator('#preview-shape').selectOption('sphere');await expect(status).toHaveAttribute('data-preview-shape','sphere');
 await page.locator('#preview-shape').selectOption('box');await expect(status).toHaveAttribute('data-preview-shape','box');
 await page.locator('#preview-shape').selectOption('sphere');await expect(status).toHaveAttribute('data-preview-shape','sphere');
 await page.screenshot({path:'test-results/stitch-materials.png',fullPage:true});
});
