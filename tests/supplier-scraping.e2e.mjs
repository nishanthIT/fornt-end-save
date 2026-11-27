// Local UI fixtures only; backend transactions/worker have separate real PG tests.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PAYMI_PLAYWRIGHT_MODULE||'playwright-core');
const site=process.env.PAYMI_BROWSER_ORIGIN||'http://127.0.0.1:4186';
assert.ok(['127.0.0.1','localhost'].includes(new URL(site).hostname));
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true});
const errors=[];
try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
  let role='ADMIN',syncs=0,starts=0,dhamechaJob=null;const calls=[];
  let holdSuccessfulRefresh=false,markRefreshHeld;const heldRefresh=new Promise(resolve=>{markRefreshHeld=resolve;}),pendingRefreshes=[];
  const loginError='Dhamecha sign-in required. Open the Dhamecha app on the saved device, sign in, then retry Start.';
  const job={id:'fixture',supplier:'BESTWAY',status:'COMPLETED',progress:{success:1,failed:0,total:1,percent:100},updatedAt:new Date().toISOString()};
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==site)return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    calls.push(url.pathname);let body={success:true,data:[]},status=200;
    if(url.pathname==='/api/auth/me')body={user:{id:1,name:'Fixture',userType:role,companyAccess:{role,permissions:[]}}};
    else if(url.pathname.endsWith('/supplier-scraping/suppliers')){
      if(holdSuccessfulRefresh){markRefreshHeld();await new Promise(resolve=>pendingRefreshes.push(resolve));}
      body={suppliers:[{key:'DHAMECHA',name:'Dhamecha',available:false,prerequisite:'Saved device offline. Start will connect it and check login.',latestJob:dhamechaJob,lastSuccessfulScrape:null},{key:'BESTWAY',name:'bestway',available:true,prerequisite:'Session ready',latestJob:job,lastSuccessfulScrape:new Date().toISOString()}]};
    }
    else if(url.pathname.endsWith('/supplier-scraping/jobs')&&route.request().method()==='POST'){
      assert.deepEqual(route.request().postDataJSON(),{supplier:'DHAMECHA'});starts++;
      if(starts===1){status=409;body={error:loginError};}
      else{
        assert.equal(starts,2,'Start must not submit duplicate jobs');
        dhamechaJob={id:'dhamecha-fixture',supplier:'DHAMECHA',status:'QUEUED',progress:{success:0,failed:0,total:1,percent:0},updatedAt:new Date().toISOString()};
        status=202;body={job:dhamechaJob};
      }
    }
    else if(url.pathname.endsWith('/jobs/dhamecha-fixture/review'))body={rows:[],total:0,page:1,summary:{total:0,eligible:0,blocked:0},reviewToken:null};
    else if(url.pathname.endsWith('/jobs/dhamecha-fixture'))body={job:dhamechaJob,logs:[{id:'dhamecha-log',level:'info',message:'Dhamecha device connected; scraping job queued.',createdAt:new Date().toISOString()}]};
    else if(url.pathname.endsWith('/jobs/fixture/review'))body={rows:[{id:'row',title:'Observed Bestway product',barcode:'5010511482313',packLabel:'120g × 1',regularPrice:null,promotionPrice:null,effectivePrice:'1.29',previousPrice:1.49,change:'Decreased',status:'ELIGIBLE',reasons:[],promotionText:'Promotion ends 8th Oct'}],total:1,page:1,summary:{total:1,eligible:1,blocked:0,changed:1},reviewToken:'review-token'};
    else if(url.pathname.endsWith('/jobs/fixture/sync')){assert.equal(route.request().postDataJSON().reviewToken,'review-token');syncs++;job.status='SYNCING';body={job};}
    else if(url.pathname.endsWith('/jobs/fixture'))body={job,logs:[{id:'log',level:'info',message:'Scraper completed.',createdAt:new Date().toISOString()}]};
    return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  });
  page.on('pageerror',e=>errors.push(e.message));await page.goto(site+'/login');await page.getByRole('navigation').waitFor();
  await page.getByRole('link',{name:'Supplier Scraping',exact:true}).click();
  await page.getByRole('heading',{name:'Supplier Scraping Management'}).waitFor();
  assert.equal(await page.getByText('Dhamecha',{exact:true}).count(),1);
  const startDhamecha=page.locator('button[aria-describedby="supplier-DHAMECHA-readiness"]');
  assert.equal(await startDhamecha.isEnabled(),true,'An offline saved Dhamecha device must not disable Start');
  const failedStart=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/jobs')&&response.request().method()==='POST');
  await startDhamecha.click();assert.equal((await failedStart).status(),409);
  await page.getByRole('alert').filter({hasText:loginError}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('button[aria-describedby="supplier-DHAMECHA-readiness"]').disabled);
  // Wait for a subsequent background refresh, so polling cannot erase the action error.
  await page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/suppliers'));
  assert.equal(await page.getByRole('alert').filter({hasText:loginError}).isVisible(),true);
  assert.equal(await startDhamecha.isEnabled(),true,'A failed start must allow retry');
  holdSuccessfulRefresh=true;
  const acceptedStart=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/jobs')&&response.request().method()==='POST');
  await startDhamecha.click();assert.equal((await acceptedStart).status(),202);
  const live=page.getByRole('dialog');await live.getByRole('heading',{name:'Dhamecha · QUEUED',exact:true}).waitFor();
  await live.getByRole('log').getByText('Dhamecha device connected; scraping job queued.').waitFor();
  await heldRefresh;
  assert.equal(await startDhamecha.isDisabled(),true,'Queued Dhamecha job must disable another Start');
  assert.equal(await page.getByRole('alert').filter({hasText:loginError}).count(),0);
  await live.getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(await startDhamecha.isDisabled(),true);
  const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/suppliers'));
  holdSuccessfulRefresh=false;for(const release of pendingRefreshes)release();await refreshed;
  await page.waitForFunction(()=>document.querySelector('button[aria-describedby="supplier-DHAMECHA-readiness"]').getAttribute('aria-busy')==='false');
  assert.equal(await startDhamecha.isDisabled(),true,'Queued status must retain the guard after refresh settles');
  await page.getByRole('button',{name:'Review live results',exact:true}).click();
  await page.getByRole('dialog').getByRole('log').getByText('Dhamecha device connected; scraping job queued.').waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();assert.equal(starts,2);
  await page.getByRole('button',{name:'Review scraped data'}).last().click();
  const review=page.getByRole('dialog');await review.getByText('Observed Bestway product').waitFor();
  assert.equal(await review.getByRole('cell',{name:'Unknown',exact:true}).count(),1);
  await review.getByRole('button',{name:'Sync to database'}).click();assert.equal(syncs,0);
  await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(syncs,0);
  await review.getByRole('button',{name:'Sync to database'}).click();await page.getByRole('button',{name:'Confirm synchronization'}).click();
  await page.getByText('bestway · SYNCING',{exact:true}).waitFor();assert.equal(syncs,1);
  role='EMPLOYEE';await page.goto(site+'/login');await page.getByRole('navigation').waitFor();
  assert.equal(await page.getByRole('link',{name:'Supplier Scraping',exact:true}).count(),0);
  await page.goto(site+'/supplier-scraping');await page.waitForURL(/\/(employee-dashboard|login)$/);
  await context.close();

  // Isolate Bestway's unavailable login/retry lifecycle from the completed
  // Bestway job used above for review, synchronization and staff guards.
  const bestwayContext=await browser.newContext({viewport:{width:1440,height:1000}}),bestwayPage=await bestwayContext.newPage();
  let bestwayStarts=0,bestwayJob=null,holdBestwayRefresh=false,markBestwayRefreshHeld;
  const bestwayRefreshHeld=new Promise(resolve=>{markBestwayRefreshHeld=resolve;}),pendingBestwayRefreshes=[];
  const bestwayLoginError='Bestway sign-in required. Complete login in the Bestway browser on the scraper worker, then retry Start.';
  await bestwayContext.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==site)return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    let body={success:true,data:[]},status=200;
    if(url.pathname==='/api/auth/me')body={user:{id:1,name:'Fixture',userType:'ADMIN',companyAccess:{role:'ADMIN',permissions:[]}}};
    else if(url.pathname.endsWith('/supplier-scraping/suppliers')){
      if(holdBestwayRefresh){markBestwayRefreshHeld();await new Promise(resolve=>pendingBestwayRefreshes.push(resolve));}
      body={suppliers:[{key:'DHAMECHA',name:'Dhamecha',available:true,prerequisite:'Session ready',latestJob:null,lastSuccessfulScrape:null},{key:'BESTWAY',name:'bestway',available:false,prerequisite:'Saved Bestway session needs sign-in. Start will prepare the browser and check login.',latestJob:bestwayJob,lastSuccessfulScrape:null}]};
    }
    else if(url.pathname.endsWith('/supplier-scraping/jobs')&&route.request().method()==='POST'){
      assert.deepEqual(route.request().postDataJSON(),{supplier:'BESTWAY'});bestwayStarts++;
      if(bestwayStarts===1){status=409;body={error:bestwayLoginError};}
      else{
        assert.equal(bestwayStarts,2,'Bestway Start must not submit duplicate jobs');
        bestwayJob={id:'bestway-start-fixture',supplier:'BESTWAY',status:'QUEUED',progress:{success:0,failed:0,total:null,percent:null},updatedAt:new Date().toISOString()};
        status=202;body={job:bestwayJob};
      }
    }
    else if(url.pathname.endsWith('/jobs/bestway-start-fixture/review'))body={rows:[],total:0,page:1,summary:{total:0,eligible:0,blocked:0},reviewToken:null};
    else if(url.pathname.endsWith('/jobs/bestway-start-fixture'))body={job:bestwayJob,logs:[{id:'bestway-log',level:'info',message:'Bestway session verified; scraping job queued.',createdAt:new Date().toISOString()}]};
    return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  });
  bestwayPage.on('pageerror',e=>errors.push(e.message));
  await bestwayPage.goto(site+'/login');await bestwayPage.getByRole('navigation').waitFor();
  await bestwayPage.getByRole('link',{name:'Supplier Scraping',exact:true}).click();
  await bestwayPage.getByRole('heading',{name:'Supplier Scraping Management'}).waitFor();
  const startBestway=bestwayPage.locator('button[aria-describedby="supplier-BESTWAY-readiness"]');
  assert.equal(await startBestway.isEnabled(),true,'An unavailable Bestway session must not disable Start');
  const failedBestwayStart=bestwayPage.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/jobs')&&response.request().method()==='POST');
  await startBestway.click();assert.equal((await failedBestwayStart).status(),409);
  await bestwayPage.getByRole('alert').filter({hasText:bestwayLoginError}).waitFor();
  await bestwayPage.waitForFunction(()=>!document.querySelector('button[aria-describedby="supplier-BESTWAY-readiness"]').disabled);
  await bestwayPage.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/suppliers'));
  assert.equal(await bestwayPage.getByRole('alert').filter({hasText:bestwayLoginError}).isVisible(),true,'Background polling must retain Bestway login instructions');
  assert.equal(await startBestway.isEnabled(),true,'A failed Bestway start must allow retry');
  holdBestwayRefresh=true;
  const acceptedBestwayStart=bestwayPage.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/jobs')&&response.request().method()==='POST');
  await startBestway.click();assert.equal((await acceptedBestwayStart).status(),202);
  const bestwayLive=bestwayPage.getByRole('dialog');
  await bestwayLive.getByRole('heading',{name:'bestway · QUEUED',exact:true}).waitFor();
  await bestwayLive.getByRole('log').getByText('Bestway session verified; scraping job queued.').waitFor();
  await bestwayRefreshHeld;
  assert.equal(await startBestway.isDisabled(),true,'Queued Bestway job must immediately disable another Start');
  assert.equal(await bestwayPage.getByRole('alert').filter({hasText:bestwayLoginError}).count(),0);
  await bestwayLive.getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(await startBestway.isDisabled(),true);
  const bestwayRefreshed=bestwayPage.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/supplier-scraping/suppliers'));
  holdBestwayRefresh=false;for(const release of pendingBestwayRefreshes)release();await bestwayRefreshed;
  await bestwayPage.waitForFunction(()=>document.querySelector('button[aria-describedby="supplier-BESTWAY-readiness"]').getAttribute('aria-busy')==='false');
  assert.equal(await startBestway.isDisabled(),true,'Bestway queued status must retain the duplicate-start guard after refresh');
  await bestwayPage.getByRole('button',{name:'Review live results',exact:true}).click();
  await bestwayPage.getByRole('dialog').getByRole('log').getByText('Bestway session verified; scraping job queued.').waitFor();
  await bestwayPage.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(bestwayStarts,2);
  await bestwayContext.close();
  assert.deepEqual(errors,[]);console.log('PASS: Dhamecha and Bestway unavailable Start, persistent actionable login errors, queued retries without duplicate jobs, live logs, two suppliers, unknown original, review confirmation, sync request, staff route guard, no browser errors');
}finally{await browser.close();}
