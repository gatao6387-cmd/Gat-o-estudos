(()=>{
const button=document.createElement('button');button.className='btn secondary';button.textContent='Meus arquivos';app.querySelector('header').append(button);
button.onclick=()=>{
 if(!user)return;const owner=user.id;
 openModal('Meus arquivos — Google Drive',`<div class="field"><label>Enviar PDF, JPG ou PNG (até 5 MB)</label><input id="gdFile" type="file" accept="application/pdf,image/jpeg,image/png"><button class="btn" id="gdUpload">Enviar arquivo</button></div><p id="gdStatus" role="status"></p><div id="gdList"></div><div class="formactions"><button class="btn ghost" id="cancel">Fechar</button></div>`,()=>{
 const msg=q('gdStatus'),list=q('gdList'),input=q('gdFile'),upload=q('gdUpload');
 const active=()=>msg.isConnected&&user?.id===owner;
 async function refresh(){try{const result=await driveRequest({action:'list'},owner);if(!active())return;list.replaceChildren();for(const f of result.files){const row=document.createElement('div');row.className='entry';const name=document.createElement('p');name.textContent=f.file_name+' · '+Math.ceil(f.size_bytes/1024)+' KB';row.append(name);const b=document.createElement('button');b.className='mini';b.textContent='Baixar';b.onclick=async()=>{b.disabled=true;try{const blob=await driveRequest({action:'download',file_id:f.id},owner);if(!active())return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=f.file_name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){if(active())msg.textContent=e.message;}finally{b.disabled=false;}};row.append(b);list.append(row);}if(!result.files.length)list.textContent='Nenhum arquivo no Drive.';}catch(e){if(active())msg.textContent=e.message;}}
 upload.onclick=async()=>{const f=input.files[0];if(!f||!driveMime[f.type]||f.size>5*1024*1024){msg.textContent='Selecione PDF, JPG ou PNG de até 5 MB.';return;}upload.disabled=true;msg.textContent='Enviando…';try{await driveUpload(f,f.name,owner);if(!active())return;input.value='';msg.textContent='Arquivo enviado.';await refresh();}catch(e){if(active())msg.textContent=e.message;}finally{upload.disabled=false;}};
 refresh();
 });
};
})();
