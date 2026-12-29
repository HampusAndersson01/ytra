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

test('header navigation stays in place when switching workspaces',async({page})=>{
 for(const width of [1920,768,390]){
  await page.setViewportSize({width,height:width===390?844:1080});
  await page.goto('/');
  const links=page.locator('.app-nav a');
  const layout=()=>page.locator('.wordmark, .app-nav a').evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).display!=='none').map(n=>({label:n.textContent, x:n.getBoundingClientRect().x,width:n.getBoundingClientRect().width})));
  await expect(page.locator('.app-header h1')).toHaveCount(0);
  await expect(links.first()).toHaveAttribute('aria-current','page');
  const github=page.getByRole('link',{name:'Repository on GitHub (opens in a new tab)'});
  await expect(github.locator('svg')).toBeVisible();
  await expect(github).toHaveAttribute('href','https://github.com/HampusAndersson01/ytra');
  const before=await layout();
  const logoOffset=await page.locator('.wordmark').evaluate(logo=>{ const a=logo.getBoundingClientRect(),b=logo.closest('header').getBoundingClientRect();return (a.top+a.height/2)-(b.top+b.height/2) });
  expect(logoOffset).toBeGreaterThan(-4);expect(logoOffset).toBeLessThan(-1);
  await page.getByRole('link',{name:'Material generator'}).click();
  await expect(page.locator('.app-header h1')).toHaveCount(0);
  await expect(links.nth(1)).toHaveAttribute('aria-current','page');
  await expect(github.locator('svg')).toBeVisible();
  expect(await layout()).toEqual(before);
  await expect(page.locator('.app-header')).toBeVisible();
  expect(await page.locator('.app-header').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
 }
});
