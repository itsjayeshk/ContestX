param([Parameter(Mandatory)][string]$Bundletool,[Parameter(Mandatory)][string]$Keys,[string]$Sdk=$env:ANDROID_HOME,[string]$Jdk=$env:JAVA_HOME,[string]$BuildDir="$PSScriptRoot/build")
$ErrorActionPreference='Stop'
if(!$IsWindows -and $PSVersionTable.PSEdition -ne 'Desktop'){throw "Use Windows for DPAPI signing"}
. "$PSScriptRoot/build.ps1" -Sdk $Sdk -Jdk $Jdk -BuildDir $BuildDir
$bundle=(Resolve-Path $Bundletool).Path
$stage="$BuildDir/module-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force "$stage/manifest","$stage/dex",$Keys | Out-Null
Invoke-BuildTool "$tools/aapt2.exe" @('link','--proto-format','-I',$android,'--manifest',"$src/AndroidManifest.xml",'-A',"$src/assets",'-o',"$BuildDir/base.apk","$BuildDir/resources.zip")
Invoke-BuildTool 'tar.exe' @('-xf',"$BuildDir/base.apk",'-C',$stage)
Move-Item -LiteralPath "$stage/AndroidManifest.xml" -Destination "$stage/manifest/AndroidManifest.xml"
Copy-Item "$BuildDir/dex/classes.dex" "$stage/dex"
Invoke-BuildTool "$Jdk/bin/jar.exe" @('cfM',"$BuildDir/base.zip",'-C',$stage,'.')
$aab="$BuildDir/ContestX.aab"
Invoke-BuildTool "$Jdk/bin/java.exe" @('-jar',$bundle,'build-bundle',"--modules=$BuildDir/base.zip","--output=$aab",'--overwrite')
$store="$Keys/upload.p12"
$file="$Keys/password.dpapi"
try{
 if(!(Test-Path $file)){
  if(Test-Path $store){throw "Missing protected password. Recover from backup."}
  $bytes=New-Object byte[] 36
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $file
 }
 $secret=Get-Content $file | ConvertTo-SecureString
 $env:CX_STORE_PASS=[Net.NetworkCredential]::new('',$secret).Password
 if(!(Test-Path $store)){
  Invoke-BuildTool "$Jdk/bin/keytool.exe" @('-genkeypair','-keystore',$store,'-storepass:env','CX_STORE_PASS','-alias','upload','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=ContestX Upload')
 }
 Invoke-BuildTool "$Jdk/bin/jarsigner.exe" @('-keystore',$store,'-storepass:env','CX_STORE_PASS',$aab,'upload')
 Invoke-BuildTool "$Jdk/bin/jarsigner.exe" @('-verify',$aab)
 Invoke-BuildTool "$Jdk/bin/java.exe" @('-jar',$bundle,'validate',"--bundle=$aab")
}finally{Remove-Item Env:CX_STORE_PASS -ErrorAction SilentlyContinue}
