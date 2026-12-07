export function hostOS(info=globalThis.navigator){
 const platform=info?.userAgentData?.platform||info?.platform||info?.userAgent||'';
 if(/win/i.test(platform))return 'windows';
 if(/mac/i.test(platform))return 'macos';
 return 'unsupported';
}

export function installCommand(os,version,id){
 if(!/^\d+\.\d+\.\d+$/.test(version)||!/^[a-p]{32}$/.test(id))throw Error('Invalid extension details');
 const folder=`KOMCA-Evidence-Maker-v${version}`;
 if(os==='windows')return `Set-Location -LiteralPath "$env:USERPROFILE\\Downloads\\${folder}" -ErrorAction Stop; & .\\install-connection.bat ${id}`;
 if(os==='macos')return `cd "$HOME/Downloads/${folder}" && sh install-connection.sh ${id}`;
 return '';
}
