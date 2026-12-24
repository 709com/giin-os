#!/usr/bin/env bash
# 撮った動画3本を、公式サイト用（正方形・無音・軽いMP4）に変える。
#   使い方： eizo/henkan.sh <素材のフォルダ> <出力のフォルダ>
#   素材の名前： idle.* / think.* / talk.*（.mov でも .mp4 でもよい）
#   出力： at-idle.mp4 / at-think.mp4 / at-talk.mp4 / at-poster.jpg
#   切り抜く高さを変えるとき： Y=0.3 eizo/henkan.sh …（0＝いちばん上、0.5＝まん中、1＝いちばん下）
#   使う秒の始まりと長さ： START=0.5 LEN=5
# 5秒ぶんを「進む→戻る」でつなぎ、くり返しの継ぎ目が目立たないようにする。
# 音声と、撮影場所などの記録（位置情報を含む）は取り除く。
set -euo pipefail
IN=$1; OUT=$2; START=${START:-0.5}; LEN=${LEN:-5}; SIZE=480
mkdir -p "$OUT"
for n in idle think talk; do
  f=$(find "$IN" -maxdepth 1 -type f -iname "$n.*" | head -1)
  [ -n "$f" ] || { echo "$n の動画が見つかりません" >&2; exit 1; }
  # 縦長の動画は顔が上寄りなので上から3割、横長はまん中で切り抜く
  y=${Y:-if(gt(ih\,iw)\,0.3\,0.5)}
  # iPhone の明るさの広い動画（HDR）は、ふつうの色に直す
  # HLG は、明るさの曲線をそのまま使い色の範囲だけ直すと、撮ったときの見た目にいちばん近い
  tone=""
  case "$(ffprobe -v error -select_streams v:0 -show_entries stream=color_transfer -of csv=p=0 "$f" | head -1)" in
    *arib-std-b67*) tone="zscale=tin=bt709:pin=bt2020:min=bt2020nc:rin=tv:t=bt709:p=bt709:m=bt709:r=tv," ;;
    *smpte2084*) tone="zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv," ;;
  esac
  ffmpeg -v error -y -ss "$START" -t "$LEN" -i "$f" -an -sn -dn -map_metadata -1 -map_chapters -1 \
    -filter_complex "[0:v:0]${tone}fps=30,crop='min(iw,ih)':'min(iw,ih)':(iw-ow)/2:'(ih-oh)*$y',scale=$SIZE:$SIZE,setsar=1,format=yuv420p,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[v]" \
    -map "[v]" -c:v libx264 -profile:v main -preset slow -crf 25 -movflags +faststart "$OUT/at-$n.mp4"
done
ffmpeg -v error -y -i "$OUT/at-idle.mp4" -frames:v 1 -update 1 -q:v 4 "$OUT/at-poster.jpg"
ls -l "$OUT" | awk 'NR>1{print $NF, int($5/1024) "KB"}'
