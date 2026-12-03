import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium}=await import(process.env.PAYMI_PLAYWRIGHT_MODULE||'playwright-core');
const site=process.env.PAYMI_BROWSER_ORIGIN||'http://127.0.0.1:4186';
assert.ok(['127.0.0.1','localhost'].includes(new URL(site).hostname));
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true});
const evidence='/tmp/paymi-supplier-account-browser';await fs.mkdir(evidence,{recursive:true});
try {
  const context=await browser.newContext({viewport:{width:1360,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const job={id:'existing-bestway',supplier:'BESTWAY',status:'INTERRUPTED',progress:{success:364,failed:1,page:19},error:'Worker interrupted. Resume from the saved checkpoint.'};
  const suppliers=[
    {key:'DHAMECHA',name:'Dhamecha',available:false,prerequisite:'Dhamecha cannot find or execute Android adb on this worker.',recovery:{code:'ADB_MISSING',category:'worker',accountEditable:false,action:'The server administrator must install the Android tools. Re-entering a password will not repair them.'},latestJob:{...job,id:'dhamecha',supplier:'DHAMECHA'},lastSuccessfulScrape:null},
    {key:'BESTWAY',name:'bestway',available:false,prerequisite:'Bestway is missing its account label.',recovery:{code:'ACCOUNT_SCOPE_REQUIRED',category:'account',accountEditable:true,action:'Open Account details and save the supplier login.'},latestJob:job,lastSuccessfulScrape:null},
    {key:'COSTCUTTER',name:'ActiveHub_CostCutter (Online)',available:false,prerequisite:'ActiveHub needs sign-in.',recovery:{code:'LOGIN_REQUIRED',category:'account',accountEditable:true,action:'Enter your ActiveHub username and password.'},latestJob:null,lastSuccessfulScrape:null},
  ];
  let updates=0,refreshes=0;
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==site)return route.abort();if(!url.pathname.startsWith('/api/'))return route.continue();
    let status=200,body={success:true,data:[]};
    if(url.pathname==='/api/auth/me')body={user:{id:1,name:'Fixture',userType:'ADMIN',companyAccess:{role:'ADMIN',permissions:[]}}};
    else if(url.pathname.endsWith('/supplier-scraping/suppliers')){refreshes++;body={suppliers};}
    else if(url.pathname.endsWith('/suppliers/BESTWAY/account')){
      if(route.request().method()==='GET')body={account:{login:'owner@example.test',accountScope:'saved-account-label',passwordConfigured:true,loginLabel:'Bestway email address'}};
      else {
        const input=route.request().postDataJSON();updates++;assert.equal(input.login,'owner@example.test');assert.equal(input.accountScope,'saved-account-label');
        if(updates===1){assert.equal(input.password,'fixture-invalid');status=409;body={accountSaved:true,error:'Bestway sign-in was not completed. Check the email and password, or complete supplier verification.',recovery:{category:'account',code:'LOGIN_REQUIRED',action:'Check your Bestway account details.'}};}
        else {assert.equal(input.password,'fixture-replacement');job.status='QUEUED';job.error=null;suppliers[1].available=true;suppliers[1].prerequisite='Bestway login and account prices are verified.';body={accountSaved:true,job};}
      }
    } else if(url.pathname.endsWith('/suppliers/COSTCUTTER/account'))body={account:{login:'',accountScope:'',passwordConfigured:false,loginLabel:'ActiveHub username'}};
    else if(route.request().method()!=='GET')assert.fail(`Unexpected application write: ${url.pathname}`);
    return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  });
  await page.goto(site+'/login');await page.getByRole('navigation').waitFor();await page.getByRole('link',{name:'Supplier Scraping',exact:true}).click();
  await page.getByRole('heading',{name:'Supplier Scraping Management'}).waitFor();
  await page.getByText('Error code: ADB_MISSING',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Account details for Dhamecha'}).count(),0);
  await page.screenshot({path:`${evidence}/diagnostics.png`,fullPage:true});
  await page.getByRole('button',{name:'Account details for bestway'}).click();
  let dialog=page.getByRole('dialog');await dialog.getByLabel('Bestway email address').waitFor();
  assert.equal(await dialog.getByLabel('Account label',{exact:true}).inputValue(),'saved-account-label');
  assert.equal(await dialog.getByLabel('Supplier password',{exact:true}).inputValue(),'');
  await dialog.getByLabel('Supplier password',{exact:true}).fill('fixture-invalid');
  await dialog.getByRole('button',{name:'Save and retry collection'}).click();
  await dialog.getByText('Account details saved. Collection has not restarted because the check below still needs attention.',{exact:true}).waitFor();
  await dialog.getByRole('alert').getByText(/Bestway sign-in was not completed/).waitFor();
  assert.equal(job.status,'INTERRUPTED');assert.equal(await dialog.getByLabel('Supplier password',{exact:true}).inputValue(),'');
  await page.screenshot({path:`${evidence}/login-recovery.png`,fullPage:true});
  await dialog.getByLabel('Supplier password',{exact:true}).fill('fixture-replacement');
  await dialog.getByRole('button',{name:'Save and retry collection'}).click();
  await page.getByText('Account details saved and collection queued. Progress will refresh automatically.',{exact:true}).waitFor();
  await page.getByText('Bestway login and account prices are verified.',{exact:true}).waitFor();
  assert.equal(updates,2);assert.ok(refreshes>=2);assert.equal(job.id,'existing-bestway');
  assert.equal(await page.getByRole('button',{name:'Account details for bestway'}).isDisabled(),true);
  await page.getByRole('button',{name:'Account details for ActiveHub_CostCutter (Online)'}).click();
  dialog=page.getByRole('dialog');await dialog.getByLabel('ActiveHub username').waitFor();
  assert.equal(await dialog.getByLabel('Supplier password',{exact:true}).getAttribute('required'),'');
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Account details for ActiveHub_CostCutter (Online)'}).click();
  await page.getByRole('dialog').getByLabel('ActiveHub username').waitFor();
  assert.equal(await page.getByRole('dialog').getByLabel('Supplier password',{exact:true}).inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log('PASS: exact worker diagnostic, supplier-specific fields, no returned password, failed login retains checkpoint and clears password, corrected login retries and refreshes, running job blocks edits, ActiveHub requires its own credentials.');
} finally {await browser.close();}
