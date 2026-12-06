const path = require('path');
const fs = require('fs');
const axios = require('axios');
const cheerio = require('cheerio');
const archiver = require('archiver');
const Project = require('../models/SavedWhiteLabelProject');
const WhiteLabelConfig = require('../models/WhiteLabelConfig');
const { parsePublicWebUrl } = require('../utils/publicWebUrl');

const slug = (s) => String(s || 'white-label').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'white-label';
function themeCss(p) { return `:root{--wl-primary:${p.primaryColor};--wl-secondary:${p.secondaryColor}}\n${p.toggles.autoTheme ? 'a,button,[role="button"]{color:var(--wl-primary)}button,[type="button"],[type="submit"]{background-color:var(--wl-primary)}' : ''}\n${p.customCss || ''}`; }
function transform(html, p, base, staticMode = false) {
  const $ = cheerio.load(html || '<!doctype html><html><head></head><body></body></html>');
  if (p.brandName) { if ($('title').length) $('title').text(p.brandName); else $('head').append(`<title>${p.brandName}</title>`); }
  if (p.faviconUrl) $('link[rel*="icon"]').remove().end().find('head').append(`<link rel="icon" href="${p.faviconUrl}">`);
  if (p.logoUrl) { const img = `<img src="${p.logoUrl}" alt="${p.brandName}" style="max-height:48px;max-width:200px">`; const target = $('header img, nav img, [class*=logo] img').first(); if (target.length) target.replaceWith(img); else $('header,nav').first().prepend(img); }
  if (p.toggles.hideHeader) $('header,body>nav').first().remove(); if (p.toggles.hideFooter) $('footer').remove();
  for (const r of p.findReplaceRules || []) if (r.find) $('body').html(($('body').html() || '').split(r.find).join(r.replace || ''));
  $('head').append(`<style>${themeCss(p).replace(/<\/style/gi, '<\\/style')}</style>`);
  if (p.customJs) $('body').append(`<script>${p.customJs.replace(/<\/script/gi, '<\\/script')}</script>`);
  if (staticMode) {
    const origin = new URL(base).origin;
    for (const attr of ['src','href','poster']) $('['+attr+']').each((_, el) => { const v = $(el).attr(attr); if (v && !/^(data:|https?:|#|javascript:|mailto:)/i.test(v)) { try { $(el).attr(attr, new URL(v, base).href); } catch (_) {} } });
    $('link[rel="stylesheet"]').each((_, el) => { const href=$(el).attr('href'); if(href) try { $(el).attr('href',new URL(href,origin).href); } catch (_) {} });
    $('head').append('<link rel="stylesheet" href="./brand-theme.css">');
  }
  return $.html();
}
exports.saveDeploy = async (req, res) => {
  try {
    const b=req.body||{}, branding=b.branding||{}, t=b.toggles||{};
    const targetUrl=await parsePublicWebUrl(b.targetUrl||b.targetSourceUrl||b.target);
    const subdomain=String(b.subdomain||b.whiteLabelDomain||b.domain||'').trim().toLowerCase();
    if(!subdomain) return res.status(400).json({success:false,message:'subdomain is required'});
    const project={ clientName:b.clientName||'Client', brandName:b.clientBrandName??b.brandName??branding.brandName??'', targetUrl:targetUrl.href, subdomain,
      logoUrl:b.logoUrl??branding.logoUrl??'', faviconUrl:b.faviconUrl??branding.faviconUrl??'', primaryColor:b.primaryColor??branding.primaryColor??'#2563EB', secondaryColor:b.secondaryColor??branding.secondaryColor??'#1E40AF',
      toggles:{autoTheme:t.autoTheme??t.autoThemeColors??b.autoThemeColors??branding.autoThemeColors??true,hideFooter:t.hideFooter??b.hideFooter??branding.hideFooter??false,hideHeader:t.hideHeader??b.hideHeader??branding.hideHeader??false},
      findReplaceRules:(b.findReplaceRules||b.findAndReplace||[]).map(r=>({find:r.find??r.findText??'',replace:r.replace??r.replaceWith??''})).filter(r=>r.find), customCss:b.customCss??branding.customCss??'',customJs:b.customJs??branding.customJs??'',status:'deployed',configId:b.configId||b.id||null };
    const response=await axios.get(targetUrl.href,{timeout:12000, maxContentLength:8*1024*1024, headers:{'User-Agent':'Mozilla/5.0'}});
    project.renderedHtml=transform(response.data,project,targetUrl.href);
    const config=await WhiteLabelConfig.findOneAndUpdate({whiteLabelDomain:subdomain},{$set:{clientName:project.clientName,projectName:project.brandName||project.clientName,targetSourceUrl:project.targetUrl,whiteLabelDomain:subdomain,branding:{brandName:project.brandName,logoUrl:project.logoUrl,faviconUrl:project.faviconUrl,primaryColor:project.primaryColor,secondaryColor:project.secondaryColor,autoThemeColors:project.toggles.autoTheme,hideFooter:project.toggles.hideFooter,hideHeader:project.toggles.hideHeader,customCss:project.customCss,customJs:project.customJs},findAndReplace:project.findReplaceRules.map(r=>({findText:r.find,replaceWith:r.replace})),status:'Active',deployedAt:new Date()}},{returnDocument:'after',upsert:true,runValidators:true,setDefaultsOnInsert:true});
    project.configId=config._id;
    const saved=await Project.findOneAndUpdate({subdomain},{$set:project},{returnDocument:'after',upsert:true,runValidators:true});
    res.json({success:true,project:{...saved.toObject(),_id:String(saved._id),whiteLabelDomain:subdomain,targetSourceUrl:project.targetUrl,branding:config.branding},config,message:'White-label project deployed & saved to Projects!'});
  } catch(e) {
    const isNetwork = e.code === 'ECONNREFUSED' || e.code === 'ENOTFOUND' || e.code === 'ETIMEDOUT' || !e.response;
    res.status(isNetwork ? 502 : 400).json({ success: false, error: e.message || 'Could not deploy project', message: e.message });
  }
};
exports.list = async (_req,res)=>{try{res.json({success:true,projects:await Project.find().sort({createdAt:-1}).lean()});}catch(e){res.status(500).json({success:false,message:e.message});}};
exports.remove = async (req,res)=>{try{const p=await Project.findByIdAndDelete(req.params.projectId); if(!p)return res.status(404).json({success:false,message:'Project not found'}); res.json({success:true});}catch(e){res.status(400).json({success:false,message:e.message});}};
exports.exportZip = (mode) => async (req,res)=>{
  const p=await Project.findById(req.params.projectId).lean(); if(!p)return res.status(404).json({success:false,message:'Project not found'});
  const name=slug(p.brandName||p.clientName), folder=`${name}-${mode==='no-code'?'no-code':'with-code'}`;
  res.setHeader('Content-Type','application/zip'); res.setHeader('Content-Disposition',`attachment; filename="${folder}${mode==='no-code'?'-site':'-source'}.zip"`);
  const zip=archiver('zip',{zlib:{level:9}}); zip.on('error',e=>{if(!res.headersSent)res.status(500).end();}); zip.pipe(res);
  if(mode==='no-code') {
    const local=Object.assign({},p); const assets=[];
    for(const [field,file] of [['logoUrl','client-logo'],['faviconUrl','favicon']]) if(local[field]) try {
      const assetUrl=new URL(local[field],p.targetUrl); const response=await axios.get(assetUrl.href,{responseType:'arraybuffer',timeout:8000,maxContentLength:5*1024*1024});
      const ext=path.extname(assetUrl.pathname)|| (file==='favicon'?'.ico':'.png'); const rel=`./assets/${file}${ext}`; local[field]=rel; assets.push({name:`${folder}/assets/${file}${ext}`,data:response.data});
    } catch(_) {}
    zip.append(transform(p.renderedHtml,local,p.targetUrl,true),{name:`${folder}/index.html`}); zip.append(themeCss(p),{name:`${folder}/brand-theme.css`});
    for(const asset of assets)zip.append(asset.data,{name:asset.name});
    zip.append('Open index.html directly or upload this folder to Netlify, Vercel, or cPanel.\n',{name:`${folder}/DEPLOY-GUIDE.txt`});
  }
  else {
    const files={ 'package.json':JSON.stringify({name:folder,version:'1.0.0',scripts:{start:'node src/server.js'},dependencies:{express:'^4.21.2',axios:'^1.7.9',cheerio:'^1.0.0',cors:'^2.8.5',dotenv:'^16.4.7'}},null,2), '.env':`TARGET_URL=${p.targetUrl}\nPORT=3000\nBRAND_NAME=${p.brandName}\n`, 'whitelabel.config.json':JSON.stringify(p,null,2), 'src/server.js':`require('dotenv').config();const express=require('express'),axios=require('axios'),cors=require('cors'),{inject}=require('./injector');const app=express();app.use(cors());app.get('*',async(req,res)=>{try{const u=new URL(req.originalUrl,process.env.TARGET_URL);const r=await axios.get(u.href,{responseType:'text',validateStatus:()=>true,headers:{'user-agent':req.headers['user-agent']||''}});res.status(r.status).send(inject(r.data,require('../whitelabel.config.json')))}catch(e){res.status(502).send(e.message)}});app.listen(process.env.PORT||3000);`, 'src/injector.js':`const cheerio=require('cheerio');exports.inject=(html,c)=>{const $=cheerio.load(html);$('head').append('<style>'+require('fs').readFileSync('public/custom-overrides.css','utf8')+'</style>');if(c.brandName)$('title').text(c.brandName);if(c.logoUrl)$('header img,nav img').first().attr('src',c.logoUrl);for(const r of c.findReplaceRules||[])$('body').html(($('body').html()||'').split(r.find).join(r.replace));return $.html()};`, 'public/custom-overrides.css':themeCss(p), 'README.md':'Run npm install, then npm start. Point your domain DNS CNAME at the server hostname and configure TLS at your hosting provider.\n'};
    for(const [file,data] of Object.entries(files))zip.append(data,{name:`${folder}/${file}`});
  }
  zip.finalize();
};
