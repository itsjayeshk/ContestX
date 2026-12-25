param([string]$Sdk=$env:ANDROID_HOME,[string]$Jdk=$env:JAVA_HOME,[string]$BuildDir="$PSScriptRoot/build")
$ErrorActionPreference='Stop'
function Invoke-BuildTool($exe,[string[]]$options){
 & $exe @options
 if($LASTEXITCODE -ne 0){throw "$exe failed ($LASTEXITCODE)"}
}
$tools="$Sdk/build-tools/36.0.0"
$android="$Sdk/platforms/android-36/android.jar"
$src="$PSScriptRoot/app/src/main"
$env:JAVA_HOME=$Jdk
$env:Path="$Jdk/bin;$env:Path"
New-Item -ItemType Directory -Force "$BuildDir/classes","$BuildDir/generated","$BuildDir/dex" | Out-Null
$BuildDir=(Resolve-Path $BuildDir).Path
Invoke-BuildTool "$tools/aapt2.exe" @('compile','--dir',"$src/res",'-o',"$BuildDir/resources.zip")
Invoke-BuildTool "$tools/aapt2.exe" @('link','-I',$android,'--manifest',"$src/AndroidManifest.xml",'-A',"$src/assets",'--java',"$BuildDir/generated",'-o',"$BuildDir/app.apk","$BuildDir/resources.zip")
$files=(Get-ChildItem "$src/java","$BuildDir/generated" -Filter '*.java' -Recurse).FullName
Invoke-BuildTool "$Jdk/bin/javac.exe" (@('-encoding','UTF-8','-source','8','-target','8','-bootclasspath',"$android;$tools/core-lambda-stubs.jar",'-d',"$BuildDir/classes")+$files)
Invoke-BuildTool "$Jdk/bin/jar.exe" @('cf',"$BuildDir/classes.jar",'-C',"$BuildDir/classes",'.')
Invoke-BuildTool "$Jdk/bin/java.exe" @('-cp',"$tools/lib/d8.jar",'com.android.tools.r8.D8','--min-api','26','--lib',$android,'--output',"$BuildDir/dex","$BuildDir/classes.jar")
Invoke-BuildTool "$Jdk/bin/jar.exe" @('uf',"$BuildDir/app.apk",'-C',"$BuildDir/dex",'classes.dex')
Invoke-BuildTool "$tools/zipalign.exe" @('-f','4',"$BuildDir/app.apk","$BuildDir/aligned.apk")
$key="$BuildDir/debug.p12"
if(!(Test-Path $key)){Invoke-BuildTool "$Jdk/bin/keytool.exe" @('-genkeypair','-keystore',$key,'-storepass','android','-alias','androiddebugkey','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=Android Debug,O=Android,C=US')}
Invoke-BuildTool "$Jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'sign','--ks',$key,'--ks-pass','pass:android','--out',"$BuildDir/ContestX.apk","$BuildDir/aligned.apk")
Invoke-BuildTool "$Jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'verify','--verbose',"$BuildDir/ContestX.apk")
