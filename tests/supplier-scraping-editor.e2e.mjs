import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PAYMI_PLAYWRIGHT_MODULE||'playwright-core');
const site=process.env.PAYMI_BROWSER_ORIGIN||'http://127.0.0.1:4186';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1100}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const job={id:'job',supplier:'COSTCUTTER',status:'COMPLETED',syncStatus:'FAILED',syncError:'Synchronization failed. Correct the selected record.',progress:{success:1,synced:0},stagedCount:1,unreviewedCount:0};
 const row={id:'row',title:'Baker Street Mega Burger Buns 4 PACK',barcode:'bad',caseBarcode:null,packLabel:'7 × 4s',effectivePrice:'10.79',regularPrice:null,promotionPrice:null,previousPrice:null,status:'BLOCKED',reasons:['missing_or_invalid_gtin'],change:'Unmatched',operation:'CREATE_ASSOCIATION'};
 const fields={productName:row.title,barcode:'bad',caseBarcode:null,units:7,unitSize:'4s',effectivePrice:'10.79',regularPrice:null};
 const detail={id:'row',status:'BLOCKED',editable:true,version:0,fields:{...fields},original:{...fields},review:row,matching:[]};let reviews=0,edits=0,syncs=0;const reviewFilters=[];
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin!==site)return route.abort();if(!url.pathname.startsWith('/api/'))return route.continue();let body={success:true,data:[]},status=200;
  if(url.pathname==='/api/auth/me')body={user:{id:1,name:'Fixture',userType:'ADMIN',companyAccess:{role:'ADMIN',permissions:[]}}};
  else if(url.pathname.endsWith('/supplier-scraping/suppliers'))body={suppliers:[{key:'COSTCUTTER',name:'ActiveHub_CostCutter (Online)',available:true,prerequisite:'Ready',latestJob:job,lastSuccessfulScrape:null}]};
  else if(url.pathname.endsWith('/jobs/job/records/row/edit')){const input=route.request().postDataJSON();assert.equal(input.version,0);assert.equal(input.fields.units,7);assert.equal(input.fields.unitSize,'4s');assert.equal(input.fields.caseBarcode,'15027952005961');edits++;detail.version++;detail.fields=input.fields;row.barcode=input.fields.barcode;row.caseBarcode=input.fields.caseBarcode;row.status='ELIGIBLE';row.reasons=[];detail.status='ELIGIBLE';job.syncStatus='IDLE';job.syncError=null;body={record:detail,job};}
  else if(url.pathname.endsWith('/jobs/job/records/row/sync')){assert.equal(route.request().postDataJSON().version,1);syncs++;job.syncStatus='RUNNING';detail.editable=false;body={job,record:detail};status=202;}
  else if(url.pathname.endsWith('/jobs/job/records/row'))body={record:detail};
  else if(url.pathname.endsWith('/jobs/job/review')){reviews++;const filter=url.searchParams.get('status');reviewFilters.push(filter);const rows=filter==='BLOCKED'&&row.status!=='BLOCKED'?[]:[row];body={rows,total:rows.length,page:1,summary:{total:1,eligible:row.status==='ELIGIBLE'?1:0,blocked:row.status==='BLOCKED'?1:0},reviewToken:row.status==='ELIGIBLE'?'token':null,syncStatus:job.syncStatus,pendingCount:0};}
  else if(url.pathname.endsWith('/jobs/job'))body={job,logs:[]};
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto(site+'/login');await page.getByRole('navigation').waitFor();await page.getByRole('link',{name:'Supplier Scraping',exact:true}).click();await page.getByRole('button',{name:'Review scraped data',exact:true}).click();
 await page.getByRole('button',{name:row.title,exact:true}).waitFor();await page.waitForTimeout(4500);assert.equal(reviews,1,'A failed job must not continuously reload and disable review');
 await page.getByRole('button',{name:'Needs attention (1)',exact:true}).click();await page.getByText('Showing products that need correction. Sync to database still includes all eligible results.',{exact:true}).waitFor();assert.equal(reviewFilters.at(-1),'BLOCKED');
 await page.getByRole('button',{name:row.title,exact:true}).click();const editor=page.getByRole('dialog').last();
 await editor.getByLabel('Product barcode (retail pack)').fill('5027952005964');await editor.getByLabel('Case barcode (outer case)').fill('15027952005961');
 assert.equal(await editor.getByLabel('Retail packs per case').inputValue(),'7');assert.equal(await editor.getByLabel('Size of one retail pack').inputValue(),'4s');
 await editor.getByRole('button',{name:'Save correction',exact:true}).click();await editor.getByText('Correction saved. Matching has been checked again.',{exact:true}).waitFor();assert.equal(edits,1);await page.getByText('No products need attention in this review.',{exact:true}).waitFor();assert.equal(reviewFilters.at(-1),'BLOCKED','Saving retains the attention filter');
 await editor.getByRole('button',{name:'Synchronize this product',exact:true}).click();await editor.getByText('This product has been queued for synchronization. Other rows are excluded.',{exact:true}).waitFor();assert.equal(syncs,1);await editor.getByRole('button',{name:'Close details',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Needs attention (0)',exact:true}).getAttribute('aria-pressed'),'true');await page.getByRole('button',{name:'All results',exact:true}).click();await page.getByRole('button',{name:row.title,exact:true}).waitFor();assert.equal(reviewFilters.at(-1),null);assert.deepEqual(errors,[]);
 console.log('PASS: Failed sync remains actionable; clickable mismatch editor separates barcodes and nested quantities, saves audited correction and synchronizes only the selected row; attention filtering persists through corrections and can return to all results.');
}finally{await browser.close();}
