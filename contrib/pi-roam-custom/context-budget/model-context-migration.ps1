[CmdletBinding(SupportsShouldProcess=$true)]
param([Parameter(Mandatory=$true)][string]$ModelsFile)
$ErrorActionPreference='Stop'
$Path=(Resolve-Path -LiteralPath $ModelsFile).Path
if((Split-Path $Path -Leaf) -notin @('models.json','models.example.json')){throw 'Expected only a Pi model configuration file.'}
$official=@(
 'gpt-5.4','gpt-5.5','gpt-5.6-luna','gpt-5.6-sol','gpt-5.6-terra',
 'gpt-6-astra','gpt-6-luna','gpt-6-sol','gpt-6.1-sol','gpt-6.1-terra',
 'gpt-6.2-astra','gpt-6.2-sol','gpt-6.3-astra'
)
# Read local config in memory; never print arbitrary fields or credentials.
$config=Get-Content -Raw -LiteralPath $Path | ConvertFrom-Json
$provider=$config.providers.PSObject.Properties['hermes-openai'].Value
if(!$provider -or $provider.baseUrl -ne 'https://api.openai.com/v1' -or $provider.api -ne 'openai-responses'){
 throw 'Expected the explicitly configured official OpenAI Responses provider hermes-openai.'
}
$changed=@()
foreach($model in $provider.models){
 if($model.id -notin $official){continue}
 if($model.contextWindow -eq 1050000){continue}
 if($model.contextWindow -ne 272000 -or !($model.cost.tiers|Where-Object inputTokensAbove -eq 272000)){
  throw "Unexpected metadata for $($model.id); review the current provider catalog before changing."
 }
 $model.contextWindow=1050000
 $changed+=$model.id
}
if(!$changed.Count){Write-Output 'All matched model windows already correct; no write.';return}
Write-Output "Will correct $($changed.Count) documented model window entries from 272000 to 1050000."
# This changes metadata only. Install/verify the short-price compaction policy before applying in production.
if($PSCmdlet.ShouldProcess($Path,'Back up configuration and update documented context windows only')){
 $dir=Split-Path $Path -Parent
 $stamp=Get-Date -Format 'yyyyMMdd-HHmmssfff'
 $temp=Join-Path $dir ("models-context-"+$stamp+".tmp")
 $backup=Join-Path $dir ("models-context-before-"+$stamp+".json")
 try{
  $acl=Get-Acl -LiteralPath $Path
  $config|ConvertTo-Json -Depth 100|Set-Content -LiteralPath $temp -Encoding utf8NoBOM
  Set-Acl -LiteralPath $temp -AclObject $acl
  [IO.File]::Replace($temp,$Path,$backup,$true)
  Set-Acl -LiteralPath $backup -AclObject $acl
  Write-Output "Corrected $($changed.Count) model context windows; original locally backed up."
 }finally{
  if(Test-Path -LiteralPath $temp -PathType Leaf){Remove-Item -LiteralPath $temp -Force}
 }
}
