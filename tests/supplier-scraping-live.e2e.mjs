// Local browser fixtures: backend tests verify real snapshot/transaction behavior.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PAYMI_PLAYWRIGHT_MODULE||'playwright-core');
const site=process.env.PAYMI_BROWSER_ORIGIN||'http://127.0.0.1:4186';
assert.ok(['127.0.0.1','localhost'].includes(new URL(site).hostname));
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true});
const errors=[];
try{
  const context=await browser.newContext({viewport:{width:1440,height:1100}}),page=await context.newPage();
  const job={id:'live-activehub',supplier:'COSTCUTTER',status:'QUEUED',syncStatus:'IDLE',stagedCount:0,unreviewedCount:0,progress:{success:0,failed:0,total:null,synced:0},updatedAt:new Date().toISOString()};
  const rows=[
    {id:'matched',title:'Verified ActiveHub product',barcode:'5010511482313',packLabel:'12 × 120g',regularPrice:null,promotionPrice:null,effectivePrice:'8.49',previousPrice:null,change:'New supplier price',status:'ELIGIBLE',reasons:[],promotionText:null,operation:'CREATE_ASSOCIATION'},
    {id:'unknown',title:'Newly discovered product',barcode:'5000111000001',packLabel:'6 × 500ml',regularPrice:null,promotionPrice:null,effectivePrice:'10.00',previousPrice:null,change:'Unmatched',status:'BLOCKED',reasons:['unmatched_product'],promotionText:null},
    {id:'quantity',title:'Verified additional case',barcode:'5010511482313',packLabel:'24 × 120g',regularPrice:null,promotionPrice:null,effectivePrice:'15.99',previousPrice:null,change:'New quantity',status:'ELIGIBLE',reasons:[],promotionText:null,operation:'CREATE_TIER'},
  ];
  let revision=0,snapshot=[],syncs=0,refreshes=0;
  const review=()=>({rows:snapshot,total:snapshot.length,page:1,pendingCount:job.unreviewedCount,preparedAt:'2026-11-20T03:00:00Z',syncStatus:job.syncStatus,
    summary:{total:snapshot.length,eligible:snapshot.filter(row=>row.status==='ELIGIBLE').length,blocked:snapshot.filter(row=>row.status==='BLOCKED').length,synced:snapshot.filter(row=>row.status==='SYNCED').length,newAssociations:snapshot.filter(row=>row.status==='ELIGIBLE'&&row.operation==='CREATE_ASSOCIATION').length,newTiers:snapshot.filter(row=>row.status==='ELIGIBLE'&&row.operation==='CREATE_TIER').length},
    reviewToken:job.syncStatus==='IDLE'&&snapshot.some(row=>row.status==='ELIGIBLE')?`snapshot-${revision}`:null});
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==site)return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    let body={success:true,data:[]},status=200;
    if(url.pathname==='/api/auth/me')body={user:{id:1,name:'Fixture',userType:'ADMIN',companyAccess:{role:'ADMIN',permissions:[]}}};
    else if(url.pathname.endsWith('/supplier-scraping/suppliers'))body={suppliers:[{key:'DHAMECHA',name:'Dhamecha',available:true,prerequisite:'Ready',latestJob:null,lastSuccessfulScrape:null},{key:'BESTWAY',name:'bestway',available:true,prerequisite:'Ready',latestJob:null,lastSuccessfulScrape:null},{key:'COSTCUTTER',name:'ActiveHub_CostCutter (Online)',available:true,prerequisite:'Catalogue session ready',latestJob:job,lastSuccessfulScrape:null}]};
    else if(url.pathname.endsWith('/jobs/live-activehub/review/refresh')){
      assert.notEqual(job.syncStatus,'RUNNING','A running sync must not allow refresh');refreshes++;revision++;snapshot=rows.slice(0,job.stagedCount).map(row=>({...row}));job.unreviewedCount=0;job.syncStatus='IDLE';
    }
    else if(url.pathname.endsWith('/jobs/live-activehub/review'))body=review();
    else if(url.pathname.endsWith('/jobs/live-activehub/sync')){
      assert.equal(route.request().postDataJSON().reviewToken,`snapshot-${revision}`);syncs++;job.syncStatus='RUNNING';assert.equal(job.status,'RUNNING','Partial sync must not replace scraping state');body={job};status=202;
    }
    else if(url.pathname.endsWith('/jobs/live-activehub'))body={job,logs:[{id:'log',level:'info',message:'ActiveHub catalogue discovery is running.',createdAt:new Date().toISOString()}]};
    return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  });
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(site+'/login');await page.getByRole('navigation').waitFor();await page.getByRole('link',{name:'Supplier Scraping',exact:true}).click();
  await page.getByRole('heading',{name:'Supplier Scraping Management'}).waitFor();
  assert.equal(await page.getByText('ActiveHub_CostCutter (Online)',{exact:true}).count(),1);
  await page.getByRole('button',{name:'Review live results',exact:true}).click();
  let dialog=page.getByRole('dialog');await dialog.getByText('No results in this review yet.',{exact:false}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Sync to database',exact:true}).isDisabled(),true);
  await dialog.getByRole('log').getByText('ActiveHub catalogue discovery is running.').waitFor();
  job.status='RUNNING';job.stagedCount=2;job.unreviewedCount=2;job.progress.success=2;
  await dialog.getByText('2 new results are waiting to be included in the review.',{exact:false}).waitFor();
  assert.equal(await dialog.getByText('Verified ActiveHub product',{exact:true}).count(),0,'Polling must not silently expand the frozen review');
  await dialog.getByRole('button',{name:'Include new results / refresh matching',exact:true}).click();
  await dialog.getByText('Verified ActiveHub product',{exact:true}).waitFor();await dialog.getByText('Add supplier product',{exact:true}).waitFor();
  await dialog.getByText('Review required',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Sync to database',exact:true}).click();
  let confirmation=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Synchronize reviewed prices?',exact:true})});
  await confirmation.getByText('including 1 new supplier product links and 0 additional quantity prices',{exact:false}).waitFor();assert.equal(syncs,0);
  await confirmation.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(syncs,0);
  await dialog.getByRole('button',{name:'Sync to database',exact:true}).click();
  confirmation=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Synchronize reviewed prices?',exact:true})});
  job.stagedCount=3;job.unreviewedCount=1;job.progress.success=3;
  await page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/jobs/live-activehub'));
  await confirmation.getByText('publish 1 verified observations',{exact:false}).waitFor();
  await confirmation.getByRole('button',{name:'Confirm synchronization',exact:true}).click();
  dialog=page.getByRole('dialog');await dialog.getByText('Synchronizing reviewed prices…',{exact:true}).waitFor();
  assert.equal(syncs,1);assert.equal(refreshes,1);assert.equal(await dialog.getByText('Verified additional case',{exact:true}).count(),0);
  assert.equal(await dialog.getByRole('button',{name:'Include new results / refresh matching',exact:true}).isDisabled(),true);
  assert.equal(await dialog.getByRole('button',{name:'Sync to database',exact:true}).isDisabled(),true);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  const card=page.locator('div.rounded-lg.border').filter({has:page.getByText('ActiveHub_CostCutter (Online)',{exact:true})}).first();
  assert.equal(await card.getByRole('button',{name:'Pause',exact:true}).isEnabled(),true,'Scrape controls remain usable during merging');
  assert.equal(await card.getByRole('button',{name:'Stop',exact:true}).isEnabled(),true);
  await card.getByRole('button',{name:'Review live results',exact:true}).click();
  dialog=page.getByRole('dialog');await dialog.getByText('Verified ActiveHub product',{exact:true}).waitFor();
  rows[0].status='SYNCED';snapshot[0].status='SYNCED';job.syncStatus='COMPLETED';job.progress.synced=1;
  await dialog.getByText('Synced',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Include new results / refresh matching',exact:true}).click();
  await dialog.getByText('Verified additional case',{exact:true}).waitFor();await dialog.getByText('Add quantity price',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Sync to database',exact:true}).click();
  confirmation=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Synchronize reviewed prices?',exact:true})});
  await confirmation.getByText('including 0 new supplier product links and 1 additional quantity prices',{exact:false}).waitFor();
  await confirmation.getByRole('button',{name:'Confirm synchronization',exact:true}).click();
  await page.getByRole('dialog').getByText('Synchronizing reviewed prices…',{exact:true}).waitFor();
  assert.equal(syncs,2);assert.equal(refreshes,2);assert.equal(job.status,'RUNNING');assert.deepEqual(errors,[]);
  console.log('PASS: Three suppliers; ActiveHub discovery, empty live review, staged preview, explicit snapshot refresh, new supplier link/quantity confirmation, later rows excluded, partial sync with running scrape controls, repeated reviewed merge, no browser errors');
}finally{await browser.close();}
