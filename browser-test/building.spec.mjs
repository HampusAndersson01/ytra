import {test,expect} from '@playwright/test';
test('playground regenerates real library geometry and validates JSON',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/playground');
 const status=page.locator('#build-status'),canvas=page.locator('#viewer canvas');
 await expect(status).toHaveAttribute('data-floors','1');await expect(canvas).toBeVisible();
 const initial=await canvas.screenshot({path:'test-results/building-initial.png'});expect(initial.length).toBeGreaterThan(8000);
 await page.locator('#floors').selectOption('2');await expect(status).toHaveAttribute('data-floors','2');
 const two=await canvas.screenshot({path:'test-results/building-two-storeys.png'});expect(two.equals(initial)).toBe(false);
 await page.locator('#roof-type').selectOption('shed');await expect(status).toHaveAttribute('data-roof','shed');
 await page.getByRole('tab',{name:'Materials'}).click();await page.locator('#wall-preset').selectOption('wall-red-brick');await expect(status).toHaveAttribute('data-wall','brick');
 const recipe=JSON.parse(await page.locator('#recipe').inputValue());expect(recipe.floors).toBe(2);expect(recipe.roof.type).toBe('shed');
 await page.locator('#json-drawer summary').click();await page.locator('#recipe').fill('{bad');await page.locator('#apply-json').click();await expect(page.locator('#error')).toContainText('Invalid JSON');
 await page.locator('#recipe').fill(JSON.stringify({...recipe,width:14}));await page.locator('#apply-json').click();
 await expect(status).toHaveAttribute('data-width','14');await page.getByRole('tab',{name:'Building'}).click();await expect(page.locator('#width')).toHaveValue('14');
 await page.setViewportSize({width:390,height:844});await expect(canvas).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await page.screenshot({path:'test-results/building-mobile.png',fullPage:true});
 expect(errors).toEqual([]);
});
test('generated texture recipe transfers to building and supports download',async({page})=>{
 await page.goto('/materials');
 await expect(page.locator('#status')).toContainText('tiled material');
 await page.locator('#category').selectOption('wall');await page.locator('#preset').selectOption('wall-red-brick');
 await expect(page.locator('#status')).toHaveAttribute('data-preset','wall-red-brick');
 const m=JSON.parse(await page.locator('#material-json').inputValue());
 expect(m.pattern).toBe('brick');
 const downloadPromise=page.waitForEvent('download');await page.locator('#download-texture').click();expect((await downloadPromise).suggestedFilename()).toContain('.png');
 await page.locator('#use-in-building').click();await expect(page.locator('#build-status')).toHaveAttribute('data-wall','brick');
 const r=JSON.parse(await page.locator('#recipe').inputValue());expect(r.materials.wall).toEqual(m);
});
test('carport remains open and generated material preserves existing building dimensions',async({page})=>{
 await page.goto('/playground');await expect(page.locator('#build-status')).toHaveAttribute('data-floors','1');
 await page.locator('#type').selectOption('carport');await expect.poll(async()=>JSON.parse(await page.locator('#recipe').inputValue()).type).toBe('carport');
 expect(JSON.parse(await page.locator('#recipe').inputValue()).openings).toBeUndefined();
 await page.locator('#type').selectOption('house');await page.locator('#width').fill('13');await expect(page.locator('#build-status')).toHaveAttribute('data-width','13');
 await page.getByRole('link',{name:'Material generator'}).click();await page.locator('#category').selectOption('wall');await page.locator('#preset').selectOption('wall-mineral-plaster');await expect(page.locator('#status')).toHaveAttribute('data-preset','wall-mineral-plaster');
 await page.locator('#use-in-building').click();await expect(page.locator('#build-status')).toHaveAttribute('data-width','13');await expect(page.locator('#build-status')).toHaveAttribute('data-wall','plaster');
});
test('custom recipe surface references and transferred glass survive further edits',async({page})=>{
 await page.goto('/playground');await expect(page.locator('#build-status')).toHaveAttribute('data-floors','1');
 const initial=JSON.parse(await page.locator('#recipe').inputValue());
 const r={...initial,materials:{...initial.materials,extra:initial.materials.foundation},surfaces:{...initial.surfaces,gutters:'extra'},openings:[{id:'one',kind:'window',style:'fixed',wall:'front',floor:0,offset:2,bottom:.8,width:1,height:1}]};
 await page.locator('#json-drawer summary').click();await page.locator('#recipe').fill(JSON.stringify(r));await page.locator('#apply-json').click();await expect(page.locator('#build-status')).toContainText('1 openings');
 await page.getByRole('link',{name:'Material generator'}).click();await page.locator('#category').selectOption('glass');await page.locator('#preset').selectOption('glass-blue');await expect(page.locator('#status')).toHaveAttribute('data-preset','glass-blue');
 await page.locator('#use-in-building').click();await expect(page.locator('#build-status')).toContainText('1 openings');await page.locator('#width').fill('11');await expect(page.locator('#build-status')).toHaveAttribute('data-width','11');
 const updated=JSON.parse(await page.locator('#recipe').inputValue());expect(updated.openings[0].glassMaterial).toBe('glass');expect(updated.materials.glass.baseColor.toLowerCase()).toBe('#293e53');expect(updated.surfaces.gutters).toBe('extra');
});
test('recommended colors apply to building JSON, retain custom selection and change with materials',async({page})=>{
 await page.goto('/');await expect(page.locator('#build-status')).toHaveAttribute('data-floors','1');
 await page.getByRole('tab',{name:'Materials'}).click();const wall=page.locator('#wall-palette');await expect(wall.getByRole('button')).toHaveCount(8);
 const sage=wall.getByRole('button',{name:'Sage green',exact:true});await sage.click();await expect(sage).toHaveAttribute('aria-pressed','true');
 await expect.poll(async()=>JSON.parse(await page.locator('#recipe').inputValue()).materials.wall.baseColor.toLowerCase()).toBe('#879583');
 await page.locator('#wall-color').fill('#126abc');
 await expect(wall.getByRole('button',{pressed:true})).toHaveCount(0);await expect(wall.locator('.palette-caption')).toContainText('Custom');
 await expect.poll(async()=>JSON.parse(await page.locator('#recipe').inputValue()).materials.wall.baseColor.toLowerCase()).toBe('#126abc');
 await page.locator('#wall-preset').selectOption('wall-red-brick');await expect(wall.getByRole('button',{name:'Buff brick',exact:true})).toBeVisible();await expect(sage).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test('material generator swatches update exported recipe and transfer to the building',async({page})=>{
 await page.goto('/materials');await expect(page.locator('#status')).toContainText('tiled material');
 const palette=page.locator('#recommended-palette');
 await page.locator('#preset').selectOption('roof-single-pan');await expect(palette.getByRole('button',{name:'Natural terracotta',exact:true})).toBeVisible();
 await palette.getByRole('button',{name:'Deep clay red',exact:true}).click();
 await expect.poll(async()=>JSON.parse(await page.locator('#material-json').inputValue()).baseColor.toLowerCase()).toBe('#874234');
 await page.locator('#use-in-building').click();await expect(page.locator('#build-status')).toHaveAttribute('data-floors','1');
 await page.getByRole('tab',{name:'Materials'}).click();await expect(page.locator('#roof-color')).toHaveValue('#874234');
});
test('weathering visibly changes color in the real renderer and exports condition',async({page})=>{
 await page.goto('/materials');await page.locator('#category').selectOption('wall');await page.locator('#preset').selectOption('wall-falu-batten');await expect(page.locator('#status')).toHaveAttribute('data-preset','wall-falu-batten');
 const canvas=page.locator('#viewport canvas');await canvas.screenshot({path:'test-results/wall-fresh.png'});
 await page.locator('#condition').press('Home');await expect(page.locator('#status')).toHaveAttribute('data-condition','0');
 await canvas.screenshot({path:'test-results/wall-faded.png'});
 expect(JSON.parse(await page.locator('#material-json').inputValue()).condition).toBe(0);
});
test('roof rotation and individual window/door dimensions update the blueprint and the rendered building',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status');await expect(status).toHaveAttribute('data-floors','1');
 const canvas=page.locator('#viewer canvas'),initial=await canvas.screenshot();
 await page.locator('#roof-rotation').selectOption('90');await expect(status).toHaveAttribute('data-rotation','90');
 expect((await canvas.screenshot()).equals(initial)).toBe(false);await page.locator('#roof-type').selectOption('shed');await expect(status).toHaveAttribute('data-roof','shed');
 await page.locator('#roof-rotation').selectOption('270');await expect(status).toHaveAttribute('data-rotation','270');
 const initialRecipe=JSON.parse(await page.locator('#recipe').inputValue());
 const win=initialRecipe.openings.find(o=>o.kind==='window');await page.getByRole('tab',{name:'Openings'}).click();
 await page.locator('#opening-select').selectOption(win.id);await page.locator('#opening-width').fill('1.10');await page.locator('#opening-height').fill('1.15');await page.locator('#opening-style').selectOption('picture');await page.locator('#apply-opening').click();
 await expect.poll(async()=>JSON.parse(await page.locator('#recipe').inputValue()).openings.find(o=>o.id===win.id).width).toBe(1.1);
 const door=initialRecipe.openings.find(o=>o.kind==='door');
 await page.locator('#opening-select').selectOption(door.id);await page.locator('#opening-width').fill('1.35');await page.locator('#opening-height').fill('2.25');await page.locator('#opening-style').selectOption('french');await page.locator('#apply-opening').click();
 await expect.poll(async()=>JSON.parse(await page.locator('#recipe').inputValue()).openings.find(o=>o.id===door.id).style).toBe('french');
 const r=JSON.parse(await page.locator('#recipe').inputValue());expect(r.openings.find(o=>o.id===door.id).height).toBe(2.25);expect(r.roof.rotationDegrees).toBe(270);
 await page.locator('#opening-width').fill('99');await page.locator('#apply-opening').click();await expect(page.locator('#error')).toContainText('opening width');
 expect(JSON.parse(await page.locator('#recipe').inputValue()).openings.find(o=>o.id===door.id).width).toBe(1.35);
});
test('foundation and entrance access options update grade and raised entry',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status');await expect(status).toHaveAttribute('data-floors','1');
 await page.locator('#foundation-height').fill('0');await expect(status).toHaveAttribute('data-foundation','0');
 const canvas=page.locator('#viewer canvas'),ground=await canvas.screenshot({path:'test-results/ground-level.png'});
 await page.locator('#foundation-height').fill('.85');await page.locator('#entrance-access').selectOption('wide');await expect(status).toHaveAttribute('data-foundation','0.85');await expect(status).toHaveAttribute('data-entrance-access','wide');
 expect((await canvas.screenshot({path:'test-results/raised-wide-steps.png'})).equals(ground)).toBe(false);
 const r=JSON.parse(await page.locator('#recipe').inputValue());expect(r.foundationHeight).toBe(.85);expect(r.entranceAccess).toBe('wide');
});
test('window counts can be changed independently for each facade and storey',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status');await expect(status).toHaveAttribute('data-floors','1');
 await page.locator('#floors').selectOption('2');await expect(status).toHaveAttribute('data-floors','2');
 await page.getByRole('tab',{name:'Openings'}).click();await page.locator('#window-count-floor').selectOption('1');await page.locator('#count-front').fill('3');await page.locator('#count-back').fill('0');await page.locator('#apply-counts').click();
 const parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect.poll(async()=>(await parsed()).openings.filter(o=>o.kind==='window'&&o.wall==='front'&&o.floor===1).length).toBe(3);
 expect((await parsed()).openings.filter(o=>o.kind==='window'&&o.wall==='back'&&o.floor===1).length).toBe(0);
 await page.locator('#window-count-floor').selectOption('0');await page.locator('#count-left').fill('1');await page.locator('#apply-counts').click();
 await expect.poll(async()=>(await parsed()).openings.filter(o=>o.kind==='window'&&o.wall==='left'&&o.floor===0).length).toBe(1);
 expect((await parsed()).openings.filter(o=>o.kind==='window'&&o.wall==='front'&&o.floor===1).length).toBe(3);
 await page.getByRole('tab',{name:'Building'}).click();await page.locator('#type').selectOption('carport');await expect.poll(async()=>(await parsed()).type).toBe('carport');
 await page.getByRole('tab',{name:'Openings'}).click();await page.locator('#window-count-floor').selectOption('0');await page.locator('#count-back').fill('2');await page.locator('#apply-counts').click();
 await expect.poll(async()=>(await parsed()).openings?.filter(o=>o.kind==='window'&&o.wall==='back').length).toBe(2);
 expect((await parsed()).openings.filter(o=>o.kind==='window'&&o.wall==='front').length).toBe(0);
});
test('studio workspace keeps viewport visible with compact tabs and collapsed JSON',async({page})=>{
 await page.goto('/');await expect(page.locator('#build-status')).toHaveAttribute('data-floors','1');
 await page.screenshot({path:'test-results/studio-desktop.png',fullPage:true});
 const shape=page.getByRole('tab',{name:'Building'}),openings=page.getByRole('tab',{name:'Openings'}),materials=page.getByRole('tab',{name:'Materials'});
 await expect(shape).toHaveAttribute('aria-selected','true');await expect(page.locator('#recipe')).not.toBeVisible();
 await openings.click();await expect(page.locator('#opening-select')).toBeVisible();await expect(page.locator('#width')).not.toBeVisible();
 await openings.press('ArrowRight');await expect(materials).toHaveAttribute('aria-selected','true');await expect(page.locator('#wall-palette')).toBeVisible();await page.screenshot({path:'test-results/studio-materials-panel.png',fullPage:true});
 await page.locator('#json-drawer summary').click();await expect(page.locator('#recipe')).toBeVisible();await page.locator('#json-drawer summary').click();await expect(page.locator('#recipe')).not.toBeVisible();
 await page.locator('#view-angle').selectOption('front');await expect(page.locator('#viewer')).toHaveAttribute('data-view','front');
 await page.setViewportSize({width:390,height:844});await expect(page.locator('#viewer canvas')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 const bounds=await page.locator('#viewer canvas').boundingBox();expect(bounds.height).toBeGreaterThan(180);
 await page.screenshot({path:'test-results/studio-mobile.png',fullPage:true});
});
test('garage count, standard port preset and live centered custom width are simple to use',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status');await expect(status).toHaveAttribute('data-floors','1');
 await page.locator('#type').selectOption('garage');
 const parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(page.locator('#garage-settings')).toBeVisible();
 await expect.poll(async()=>(await parsed()).type).toBe('garage');
 expect((await parsed()).openings.find(o=>o.kind==='door').width).toBe(2.5);
 await page.locator('#garage-count').selectOption('2');
 await expect.poll(async()=>(await parsed()).openings.filter(o=>o.kind==='door').length).toBe(2);
 await page.locator('#garage-size').selectOption('wide');
 await expect.poll(async()=>(await parsed()).openings.filter(o=>o.kind==='door').map(o=>o.width)).toEqual([3,3]);
 await page.locator('#garage-count').selectOption('1');await expect.poll(async()=>(await parsed()).openings.filter(o=>o.kind==='door').length).toBe(1);
 await page.getByRole('tab',{name:'Openings'}).click();await page.locator('#opening-select').selectOption('entrance');
 await expect(page.locator('#opening-offset')).not.toBeVisible();
 await page.locator('#opening-width').fill('4.0');await page.locator('#opening-width').press('Tab');
 await expect.poll(async()=>(await parsed()).openings.find(o=>o.kind==='door').width).toBe(4);
 const r=await parsed(),door=r.openings.find(o=>o.kind==='door');expect(door.offset+door.width/2).toBeCloseTo(r.width/2,4);
 await page.locator('#viewer canvas').screenshot({path:'test-results/studio-garage-port.png'});
 await page.setViewportSize({width:568,height:320});await page.getByRole('tab',{name:'Building'}).click();
 const height=await page.locator('.inspector-scroll').evaluate(e=>e.clientHeight);expect(height).toBeGreaterThan(100);await expect(page.locator('#garage-count')).toBeVisible();
});

test('resizing a customized building keeps doors centered, redistributes windows and retains dimensions',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(status).toHaveAttribute('data-floors','1');
 await page.locator('#type').selectOption('garage');await expect.poll(async()=>(await parsed()).type).toBe('garage');
 await page.getByRole('tab',{name:'Openings'}).click();await page.locator('#opening-select').selectOption('entrance');
 await page.locator('#opening-width').fill('3.4');await page.locator('#opening-width').press('Tab');await expect.poll(async()=>(await parsed()).openings.find(o=>o.id==='entrance').width).toBe(3.4);
 const original=await parsed(),oldSide=original.openings.find(o=>o.wall==='left');
 await page.getByRole('tab',{name:'Building'}).click();await page.locator('#width').fill('14');await expect(status).toHaveAttribute('data-width','14');
 await page.locator('#depth').fill('12');await expect.poll(async()=>(await parsed()).depth).toBe(12);
 const r=await parsed(),door=r.openings.find(o=>o.id==='entrance'),side=r.openings.find(o=>o.id===oldSide.id);
 expect(door.width).toBe(3.4);expect(door.offset+door.width/2).toBeCloseTo(7,5);expect(side.width).toBe(oldSide.width);expect(side.offset+side.width/2).toBeCloseTo(6,5);
 await page.locator('#width').fill('8');await expect(status).toHaveAttribute('data-width','8');const smaller=(await parsed()).openings.find(o=>o.id==='entrance');expect(smaller.offset+smaller.width/2).toBeCloseTo(4,5);
});

test('flat and rotated shed roofs render complete perimeter trim',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),canvas=page.locator('#viewer canvas');
 await expect(status).toHaveAttribute('data-floors','1');await page.locator('#type').selectOption('garage');
 await expect.poll(async()=>JSON.parse(await page.locator('#recipe').inputValue()).type).toBe('garage');
 await page.locator('#roof-type').selectOption('flat');await expect(status).toHaveAttribute('data-roof','flat');
 await page.locator('#fit').click();await canvas.screenshot({path:'test-results/flat-roof-trim.png'});
 await page.locator('#roof-type').selectOption('shed');await expect(status).toHaveAttribute('data-roof','shed');
 await page.locator('#roof-rotation').selectOption('90');await expect(status).toHaveAttribute('data-rotation','90');
 await page.locator('#fit').click();await canvas.screenshot({path:'test-results/shed-roof-trim.png'});
});

test('gutters and downspouts have independent preset and custom finish',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse),canvas=page.locator('#viewer canvas');
 await expect(status).toHaveAttribute('data-floors','1');await page.getByRole('tab',{name:'Materials'}).click();
 const value=async()=>{const r=await parsed();return r.materials[r.surfaces.gutters].baseColor.toLowerCase();};
 await expect.poll(value).toBe('#efede7');const trim=(await parsed()).materials[(await parsed()).surfaces.trim].baseColor;
 await canvas.screenshot({path:'test-results/white-roof-drainage.png'});
 await page.locator('#gutter-preset').selectOption('#303438');await expect.poll(value).toBe('#303438');
 await canvas.screenshot({path:'test-results/graphite-roof-drainage.png'});
 await page.locator('#gutter-color').fill('#126abc');await expect.poll(value).toBe('#126abc');await expect(page.locator('#gutter-preset')).toHaveValue('custom');
 const r=await parsed();expect(r.materials[r.surfaces.trim].baseColor).toBe(trim);
 await page.reload();await expect(status).toHaveAttribute('data-floors','1');await page.getByRole('tab',{name:'Materials'}).click();await expect(page.locator('#gutter-color')).toHaveValue('#126abc');
});

test('editing gutter color detaches a shared imported material without recoloring trim',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(status).toHaveAttribute('data-floors','1');const r=await parsed(),shared=r.surfaces.trim,original=r.materials[shared].baseColor;
 await page.locator('#json-drawer summary').click();await page.locator('#recipe').fill(JSON.stringify({...r,surfaces:{...r.surfaces,gutters:shared}}));await page.locator('#apply-json').click();
 await page.locator('#json-drawer summary').click();await page.getByRole('tab',{name:'Materials'}).click();await page.locator('#gutter-preset').selectOption('#303438');
 await expect.poll(async()=>{const p=await parsed();return p.materials[p.surfaces.gutters].baseColor.toLowerCase();}).toBe('#303438');
 const updated=await parsed();expect(updated.surfaces.gutters).not.toBe(shared);expect(updated.materials[shared].baseColor.toLowerCase()).toBe(original.toLowerCase());
});

test('window layouts use distinct styles and render a two-storey exterior',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse),canvas=page.locator('#viewer canvas');
 await expect(status).toHaveAttribute('data-floors','1');await page.locator('#floors').selectOption('2');await expect(status).toHaveAttribute('data-floors','2');
 await page.locator('#fit').click();await page.screenshot({path:'test-results/ytra-two-storey-studio.png',fullPage:true});
 await page.getByRole('tab',{name:'Openings'}).click();
 for(const style of ['triple-casement','traditional-cross','georgian','picture','double-casement']){
   await page.locator('#window-style').selectOption(style);
   await expect.poll(async()=>(await parsed()).openings.filter(o=>o.kind==='window').every(o=>o.style===style)).toBe(true);
 }
 await page.locator('#view-angle').selectOption('front');await canvas.screenshot({path:'test-results/window-double-casement.png'});
});
test('omitted-openings imported blueprint retains custom material and automatic layout after reload',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(status).toHaveAttribute('data-floors','1');const r=await parsed(),custom={...r,materials:{...r.materials,special:r.materials.roof},surfaces:{...r.surfaces,facades:{left:'special'}}};delete custom.openings;
 await page.locator('#json-drawer summary').click();await page.locator('#recipe').fill(JSON.stringify(custom));await page.locator('#apply-json').click();
 await page.reload();await expect(status).toHaveAttribute('data-floors','1');
 await page.locator('#width').fill('13');await expect(status).toHaveAttribute('data-width','13');
 const updated=await parsed();expect(updated.surfaces.facades.left).toBe('special');const door=updated.openings.find(o=>o.id==='entrance');expect(door.offset+door.width/2).toBeCloseTo(6.5,5);
});

test('individual window moves between façades and storeys with exact numeric dimensions',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(status).toHaveAttribute('data-floors','1');await page.locator('#floors').selectOption('2');await expect(status).toHaveAttribute('data-floors','2');
 const before=await parsed(),win=before.openings.find(o=>o.kind==='window'&&o.wall==='front'&&o.floor===0);
 await page.getByRole('tab',{name:'Openings'}).click();await page.locator('#opening-select').selectOption(win.id);
 await expect(page.locator('#opening-wall')).toBeVisible();await page.locator('#opening-width').fill('1.234');await page.locator('#opening-height').fill('1.345');
 await page.locator('#opening-wall').selectOption('back');await page.locator('#opening-floor').selectOption('1');await page.locator('#opening-offset').fill('4.123');await page.locator('#opening-bottom').fill('.567');
 await page.locator('#apply-opening').click();await expect.poll(async()=>(await parsed()).openings.find(o=>o.id===win.id).offset).toBe(4.123);
 const after=await parsed(),moved=after.openings.find(o=>o.id===win.id);expect(moved).toMatchObject({wall:'back',floor:1,offset:4.123,bottom:.567,width:1.234,height:1.345});
 expect(after.openings.filter(o=>o.id!==win.id)).toEqual(before.openings.filter(o=>o.id!==win.id));
 const existing=after.openings.find(o=>o.id!==win.id&&o.wall==='back'&&o.floor===1);
 await page.locator('#opening-offset').fill(String(existing.offset));await page.locator('#opening-bottom').fill(String(existing.bottom));await page.locator('#apply-opening').click();
 await expect(page.locator('#opening-error')).toContainText('overlaps');expect((await parsed()).openings.find(o=>o.id===win.id)).toEqual(moved);
});

test('batch selection updates only selected windows and rejects invalid combined placements atomically',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(status).toHaveAttribute('data-floors','1');const before=await parsed(),chosen=before.openings.filter(o=>o.kind==='window'&&o.wall==='front');
 expect(chosen.length).toBe(2);
 await page.getByRole('tab',{name:'Openings'}).click();await page.locator('#opening-filter').selectOption('window');
 for(const o of chosen)await page.getByRole('checkbox',{name:'Select '+o.id+' for batch edit',exact:true}).check();
 await expect(page.locator('#batch-selected-count')).toHaveText('2 selected');await expect(page.locator('#batch-width')).toBeVisible();
 await page.locator('#batch-width').fill('1.111');await page.locator('#batch-height').fill('1.222');await page.locator('#batch-style').selectOption('triple-casement');
 await page.locator('#batch-offset').fill('.1');await page.locator('#apply-batch').click();
 await expect.poll(async()=>(await parsed()).openings.filter(o=>chosen.some(c=>c.id===o.id)).every(o=>o.width===1.111&&o.height===1.222&&o.style==='triple-casement')).toBe(true);
 const after=await parsed();for(const o of chosen){const updated=after.openings.find(x=>x.id===o.id);expect(updated.offset+updated.width/2).toBeCloseTo(o.offset+o.width/2+.1,6);}
 expect(after.openings.filter(o=>!chosen.some(c=>c.id===o.id))).toEqual(before.openings.filter(o=>!chosen.some(c=>c.id===o.id)));
 await expect(page.locator('#selection-label')).toContainText('2 openings selected');
 await page.locator('#batch-width').fill('9');await page.locator('#apply-batch').click();await expect(page.locator('#batch-error')).toContainText('No openings were changed');expect((await parsed()).openings).toEqual(after.openings);
 await page.locator('#clear-openings').click();await expect(page.locator('#batch-selected-count')).toHaveText('0 selected');await expect(page.locator('#batch-editor')).not.toBeVisible();
});
test('Stitch-inspired layout keeps usable controls on desktop, tablet and phone',async({page})=>{
 await page.setViewportSize({width:1920,height:1080});await page.goto('/');await expect(page.locator('#validation-status')).toContainText('Valid');
 await page.getByRole('tab',{name:'Openings'}).click();await expect(page.locator('#opening-list')).toBeVisible();await page.screenshot({path:'test-results/stitch-desktop.png',fullPage:true});
 for(const viewport of [{width:768,height:1024},{width:390,height:884}]){
  await page.setViewportSize(viewport);const canvas=await page.locator('#viewer canvas').boundingBox();expect(canvas.height).toBeGreaterThan(180);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  await page.getByRole('tab',{name:'Openings'}).click();await expect(page.locator('#opening-list')).toBeVisible();await page.screenshot({path:'test-results/stitch-'+viewport.width+'.png',fullPage:true});
 }
});
test('window layout applies counts to all or selected storeys and preserves mixed blank walls',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status');await expect(status).toHaveAttribute('data-floors','1');
 await page.locator('#floors').selectOption('3');await expect(status).toHaveAttribute('data-floors','3');
 const parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 const counts=(r,wall)=>Array.from({length:3},(_,floor)=>r.openings.filter(o=>o.kind==='window'&&o.wall===wall&&o.floor===floor).length);
 await page.getByRole('tab',{name:'Openings'}).click();
 const scope=page.locator('#window-count-floor'),apply=page.locator('#apply-counts');
 await scope.selectOption('1');await page.locator('#count-back').fill('0');await apply.click();
 await expect.poll(async()=>counts(await parsed(),'back')).toEqual([2,0,2]);
 const before=await parsed();
 await scope.selectOption('all');await expect(page.locator('#count-back')).toHaveValue('');await expect(page.locator('#count-back')).toHaveAttribute('placeholder','Mixed');
 await expect(apply).toHaveText('Apply to 3 storeys');
 await page.locator('#count-front').fill('3');await apply.click();
 await expect.poll(async()=>counts(await parsed(),'front')).toEqual([3,3,3]);
 expect(counts(await parsed(),'back')).toEqual([2,0,2]);
 expect((await parsed()).openings.filter(o=>o.wall!=='front'||o.kind==='door')).toEqual(before.openings.filter(o=>o.wall!=='front'||o.kind==='door'));
 await scope.selectOption('custom');const picks=page.locator('#window-count-selection');
 await expect(picks).toBeVisible();await picks.getByRole('checkbox',{name:'Storey 2'}).uncheck();
 await page.locator('#count-right').fill('1');await apply.click();
 await expect.poll(async()=>counts(await parsed(),'right')).toEqual([1,2,1]);
 await expect(picks.getByRole('checkbox',{name:'Storey 2'})).not.toBeChecked();
 await page.locator('#count-left').fill('13');const snapshot=await parsed();await apply.click();
 await expect(page.locator('#window-count-error')).toContainText('count left');expect(await parsed()).toEqual(snapshot);
 await picks.getByRole('checkbox',{name:'Storey 1'}).uncheck();await picks.getByRole('checkbox',{name:'Storey 3'}).uncheck();await expect(apply).toBeDisabled();
 await page.setViewportSize({width:390,height:844});await expect(picks).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('parametric outlines update shape controls, roof geometry, facade counts and exact opening placement',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');
 const status=page.locator('#build-status'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse),canvas=page.locator('#viewer canvas');
 await expect(status).toHaveAttribute('data-floors','1');await page.locator('#footprint-type').selectOption('l');await expect(status).toHaveAttribute('data-footprint','l');
 await expect(page.locator('#notch-width')).toBeVisible();await page.locator('#notch-width').fill('4.3');await expect.poll(async()=>(await parsed()).footprint.notchWidth).toBe(4.3);
 await page.locator('#fit').click();await canvas.screenshot({path:'test-results/footprint-l-gable.png'});
 const rearOblique=async()=>{await page.locator('#view-angle').selectOption('back');const r=await canvas.boundingBox();await page.mouse.move(r.x+r.width*.38,r.y+r.height*.30);await page.mouse.down();await page.mouse.move(r.x+r.width*.50,r.y+r.height*.43,{steps:10});await page.mouse.up();await page.waitForTimeout(500);};
 await rearOblique();await canvas.screenshot({path:'test-results/footprint-l-gable-rear.png'});
 await page.locator('#footprint-type').selectOption('u');await expect(status).toHaveAttribute('data-footprint','u');
 await rearOblique();await canvas.screenshot({path:'test-results/footprint-u-gable-rear.png'});
 await page.locator('#roof-type').selectOption('flat');await expect(status).toHaveAttribute('data-roof','flat');await page.locator('#view-angle').selectOption('top');await canvas.screenshot({path:'test-results/footprint-u-flat.png'});
 await page.getByRole('tab',{name:'Openings'}).click();await expect(page.locator('#count-courtyard-back')).toBeVisible();await page.locator('#count-courtyard-back').fill('2');await page.locator('#apply-counts').click();
 await expect.poll(async()=>(await parsed()).openings.filter(o=>o.wall==='courtyard-back'&&o.kind==='window').length).toBe(2);
 const win=(await parsed()).openings.find(o=>o.wall==='courtyard-back'&&o.kind==='window');await page.locator('#opening-select').selectOption(win.id);
 await expect(page.locator('#opening-wall')).toHaveValue('courtyard-back');await page.locator('#opening-style').selectOption('fixed');await page.locator('#apply-opening').click();await expect.poll(async()=>(await parsed()).openings.find(o=>o.id===win.id).style).toBe('fixed');
 await page.getByRole('tab',{name:'Building'}).click();await page.locator('#notch-width').fill('4.6');await expect.poll(async()=>(await parsed()).footprint.notchWidth).toBe(4.6);
 expect((await parsed()).openings.find(o=>o.id===win.id).width).toBe(win.width);await page.reload();await expect(status).toHaveAttribute('data-footprint','u');
 await page.locator('#roof-type').selectOption('shed');await expect(status).toHaveAttribute('data-roof','shed');await page.locator('#roof-rotation').selectOption('270');await expect(status).toHaveAttribute('data-rotation','270');await page.locator('#view-angle').selectOption('perspective');await canvas.screenshot({path:'test-results/footprint-u-shed.png'});
 await page.locator('#footprint-type').selectOption('wing');await expect(status).toHaveAttribute('data-footprint','wing');await expect(page.locator('#wing-offset')).toBeVisible();await expect(page.locator('#garage-title')).toHaveText('Wing garage ports');await page.locator('#garage-count').selectOption('1');await expect.poll(async()=>(await parsed()).openings.filter(o=>o.wall==='wing-front'&&o.kind==='door').length).toBe(1);
 await page.locator('#roof-type').selectOption('gable');await expect(status).toHaveAttribute('data-roof','gable');expect(Number((await parsed()).roof.rotationDegrees)%180).toBe(90);await canvas.screenshot({path:'test-results/footprint-wing-gable.png'});
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);await expect(page.locator('#footprint-type')).toBeVisible();expect(errors).toEqual([]);
});

test('canvas raycasts select actual window and door components without treating orbit drags or wall clicks as selections',async({page})=>{
 await page.setViewportSize({width:1100,height:780});await page.goto('/');
 const status=page.locator('#build-status'),canvas=page.locator('#viewer canvas'),selection=page.locator('#opening-select');
 await expect(status).toHaveAttribute('data-floors','1');await page.locator('#floors').selectOption('2');await expect(status).toHaveAttribute('data-floors','2');
 await page.locator('#view-angle').selectOption('front');await expect(page.locator('#viewer')).toHaveAttribute('data-view','front');
 const rect=await canvas.boundingBox(),at=(x,y)=>({x:rect.width*x,y:rect.height*y});
 // Front camera fit at this deterministic viewport: upper-left glass pane,
 // then the entrance handle/leaf. Click the actual canvas, not UI mock data.
 await canvas.click({position:at(.278,.47)});await expect(page.getByRole('tab',{name:'Openings'})).toHaveAttribute('aria-selected','true');await expect(selection).toHaveValue('front-1-0');await expect(page.locator('#selection-label')).toContainText('front-1-0');
 await canvas.click({position:at(.5,.765)});await expect(selection).toHaveValue('entrance');
 await canvas.click({position:at(.42,.56)});await expect(selection).toHaveValue('entrance');
 await page.mouse.move(rect.x+rect.width*.70,rect.y+rect.height*.47);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.86,rect.y+rect.height*.40,{steps:8});await page.mouse.up();await expect(selection).toHaveValue('entrance');
 await page.locator('#fit').click();await canvas.click({position:at(.278,.47)});await expect(selection).toHaveValue('front-1-0');
 await page.getByRole('tab',{name:'Building'}).click();await page.locator('#width').fill('11');await expect(status).toHaveAttribute('data-width','11');await page.getByRole('tab',{name:'Openings'}).click();await expect(selection).toHaveValue('front-1-0');
 await page.locator('#window-count-floor').selectOption('1');await page.locator('#count-front').fill('0');await page.locator('#apply-counts').click();await expect(selection).toHaveValue('');await expect(page.locator('#selection-label')).toBeHidden();
});
test('touch taps on a generated glass pane select the same opening',async({browser,baseURL})=>{
 const context=await browser.newContext({hasTouch:true,viewport:{width:1100,height:780},baseURL});
 try{const page=await context.newPage();await page.goto('/');const status=page.locator('#build-status');await expect(status).toHaveAttribute('data-floors','1');await page.locator('#floors').selectOption('2');await expect(status).toHaveAttribute('data-floors','2');await page.locator('#view-angle').selectOption('front');await expect(page.locator('#viewer')).toHaveAttribute('data-view','front');
  const rect=await page.locator('#viewer canvas').boundingBox();await page.touchscreen.tap(rect.x+rect.width*.704,rect.y+rect.height*.47);await expect(page.locator('#opening-select')).toHaveValue('front-1-1');
 }finally{await context.close();}
});

test('importing roof recipes rebuilds legal direction choices without changing valid rotations on edits or reload',async({page})=>{
 await page.goto('/');const status=page.locator('#build-status'),rotation=page.locator('#roof-rotation'),parsed=()=>page.locator('#recipe').inputValue().then(JSON.parse);
 await expect(status).toHaveAttribute('data-floors','1');const base={schemaVersion:1,type:'house',seed:42,width:12,depth:10,floors:1};
 await page.locator('#json-drawer summary').click();
 const cases=[
  [{type:'l',notchWidth:4,notchDepth:3},'gable',180],
  [{type:'l',notchWidth:4,notchDepth:3},'shed',90],
  [{type:'u',notchWidth:4,notchDepth:3},'gable',180],
  [{type:'u',notchWidth:4,notchDepth:3},'shed',270],
  [{type:'wing',wingWidth:4,wingDepth:4,wingOffset:3},'gable',270],
  [{type:'u',notchWidth:4,notchDepth:3},'gable',0]
 ];
 for(const [footprint,type,degrees] of cases){
  const r={...base,footprint,roof:{type,pitchDegrees:25,rotationDegrees:degrees}};
  await page.locator('#recipe').fill(JSON.stringify(r));await page.locator('#apply-json').click();
  await expect(status).toHaveAttribute('data-rotation',String(degrees));await expect(rotation).toHaveValue(String(degrees));
  await page.locator('#seed').fill('43');await expect.poll(async()=>(await parsed()).seed).toBe(43);
  expect((await parsed()).roof.rotationDegrees).toBe(degrees);
 }
 await page.reload();await expect(rotation).toHaveValue('0');await page.locator('#seed').fill('44');await expect.poll(async()=>(await parsed()).seed).toBe(44);
 expect((await parsed()).roof.rotationDegrees).toBe(0);
});
