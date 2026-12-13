for i in 1 2 3 4 5; do
  rm -rf /tmp/art
  npx -y lighthouse "http://127.0.0.1:4173/ketchup/" --chrome-flags="--headless=new" --form-factor=mobile --output=json --output-path=/tmp/x.json --quiet -GA=/tmp/art >/dev/null 2>&1
  r=$(node -e "console.log(require('/tmp/x.json').runtimeError?.code||'ok')")
  echo run $i $r
  [ "$r" != ok ] && break
done
