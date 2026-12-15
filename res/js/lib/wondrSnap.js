//chatgpt block
const wondrSnap = {

    //chatgpt function
    async toPdf(canvas) {
        //72 PDF POINTS PER INCH AT 96 OUTPUT PIXELS PER INCH
        let width = (canvas.width * 72 / 96).toFixed(2);
        let height = (canvas.height * 72 / 96).toFixed(2);
        let image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 1));
        let draw = `q\n${width} 0 0 ${height} 0 0 cm\n/Im1 Do\nQ\n`;
        let objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /ProcSet [/PDF /ImageC] /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`,
            new Blob([`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`, image, '\nendstream']),
            `<< /Length ${draw.length} >>\nstream\n${draw}endstream`
        ];

        //CROSS-REFERENCE OFFSETS COUNT BYTES INCLUDING THE BINARY JPEG
        let header = new Blob(['%PDF-1.3\n%', new Uint8Array([226, 227, 207, 211]), '\n']);
        let parts = [header];
        let offset = header.size;
        let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
        for(let a = 0; a < objects.length; a++) {
            let object = new Blob([a + 1 + ' 0 obj\n', objects[a], '\nendobj\n']);
            xref += String(offset).padStart(10, '0') + ' 00000 n \n';
            parts.push(object);
            offset += object.size;
        }
        parts.push(xref, `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
        return new Blob(parts, {type: 'application/pdf'});
    },

    //chatgpt function
    async toPng(frame, options) {
        let canvas = await this.toCanvas(frame, options);
        let image = new Image();
        image.src = canvas.toDataURL('image/png');
        return image;
    },

    //chatgpt function
    async toCanvas(frame, options = {}) {

        let stage = document.createElement('canvas');
        let ctx = stage.getContext('2d', {colorSpace: 'srgb'});
        let boolNative = !!(ctx?.drawElementImage && stage.requestPaint && 'content' in stage);

        let width = frame.offsetWidth;
        let height = frame.offsetHeight;
        let bounds = frame.getBoundingClientRect();
        if(!width || !height || !bounds.width || !bounds.height) return null;

        let copy = frame.cloneNode(true);
        //KEEP MASKS, CLIPS AND GRADIENTS LOCAL TO THE DRAWABLE COPY
        let prefix = 'snap-' + Math.random().toString(36).slice(2) + '-';
        for(let node of copy.querySelectorAll('svg [id]')) node.id = prefix + node.id;
        for(let node of copy.querySelectorAll('svg, svg *')) {
            for(let attr of node.attributes) {
                if(attr.value.includes('url(')) attr.value = attr.value.replace(/url\((['"]?)#/g, 'url($1#' + prefix);
                if(attr.localName == 'href' && attr.value.startsWith('#')) attr.value = '#' + prefix + attr.value.slice(1);
            }
        }

        let selector = '.cnvLayers[data-type="text"]';
        let layers = frame.querySelectorAll(selector);
        let copies = copy.querySelectorAll(selector);
        let fonts = new Map();

        //ONLY WAIT FOR TEXT THAT CAN APPEAR INSIDE THE EXPORT FRAME
        for(let a = 0; a < layers.length; a++) {
            let layer = layers[a];
            let box = layer.getBoundingClientRect();
            if(!this.checkVisible(layer) ||
                box.right <= bounds.left || box.left >= bounds.right ||
                box.bottom <= bounds.top || box.top >= bounds.bottom) {
                copies[a].remove();
                continue;
            }

            for(let text of layer.children) {
                if(!text.textContent || !this.checkVisible(text)) continue;
                let style = getComputedStyle(text);
                let face = `${style.fontStyle} ${style.fontWeight} 16px ${style.fontFamily}`;
                fonts.set(face, (fonts.get(face) || '') + (text.innerText || text.textContent));
            }
        }

        for(let [face, text] of fonts) {
            if(!document.fonts.check(face, text)) await document.fonts.load(face, text);
        }

        //CLONING A CANVAS DOES NOT COPY ITS PIXELS
        let originals = frame.querySelectorAll('canvas');
        let canvases = copy.querySelectorAll('canvas');
        for(let a = 0; a < originals.length; a++) {
            if(originals[a].width && originals[a].height) canvases[a].getContext('2d').drawImage(originals[a], 0, 0);
        }

        stage.width = options.width ?? width;
        stage.height = options.height ?? height;
        if(options.backgroundColor) {
            ctx.fillStyle = options.backgroundColor;
            ctx.fillRect(0, 0, stage.width, stage.height);
        }
        if(!boolNative) return this.renderFrame(copy, ctx, width, height);
        stage.setAttribute('content', 'drawable');
        stage.style.cssText = `position:fixed;left:0;top:0;opacity:0;pointer-events:none;width:${width}px;height:${height}px`;
        copy.setAttribute('drawable', '');
        copy.style.cssText += `;width:${width}px;height:${height}px;left:0;top:0;transform:none;overflow:hidden`;
        stage.append(copy);
        document.body.append(stage);

        try {
            for(let img of copy.querySelectorAll('img')) {
                if(img.currentSrc || img.src) await img.decode();
            }

            let painted = await new Promise(resolve => {
                let timer = setTimeout(() => resolve(false), 3000);
                stage.onpaint = () => {
                    clearTimeout(timer);
                    resolve(true);
                };
                stage.requestPaint();
            });
            if(painted) {
                try {
                    ctx.drawElementImage(copy, 0, 0, stage.width, stage.height);
                    return stage;
                }
                catch(error) {
                    if(error.name != 'InvalidStateError' && error.name != 'NotSupportedError') throw error;
                }
            }
        }
        finally {
            stage.onpaint = null;
            stage.remove();
            copy.remove();
            stage.removeAttribute('content');
            stage.removeAttribute('style');
        }
        copy.removeAttribute('drawable');
        return this.renderFrame(copy, ctx, width, height);
    },

    //chatgpt function
    checkVisible(layer) {
        if(!layer.getClientRects().length || getComputedStyle(layer).visibility != 'visible') return false;
        for(let node = layer; node; node = node.parentElement) {
            if(Number(getComputedStyle(node).opacity) == 0) return false;
        }
        return true;
    },

    //chatgpt function
    async renderFrame(copy, ctx, width, height) {
        let output = ctx.canvas;
        let scale = Math.max(1, output.width / width, output.height / height);
        let host = document.createElement('div');
        host.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;overflow:hidden`;
        copy.style.cssText += `;width:${width}px;height:${height}px;left:0;top:0;transform:none;overflow:hidden`;
        host.append(copy);
        document.body.append(host);

        try {
            //KEEP STYLES LOCAL TO THE FRAME. NO DOCUMENT STYLESHEET SCAN.
            for(let text of copy.querySelectorAll('.cnvLayers[data-type="text"] > *')) {
                if(text.textContent && text.getClientRects().length) this.paintText(text, scale);
            }
            for(let canvas of copy.querySelectorAll('canvas')) {
                let img = document.createElement('img');
                let style = getComputedStyle(canvas);
                if(Number(style.opacity) == 0 || style.display == 'none') {
                    canvas.remove();
                    continue;
                }
                img.style.cssText = canvas.style.cssText;
                img.style.width = style.width;
                img.style.height = style.height;
                img.style.opacity = style.opacity;
                img.src = canvas.toDataURL();
                canvas.replaceWith(img);
            }
            for(let img of copy.querySelectorAll('img, svg image')) {
                let source = img.getAttribute('src') || img.getAttribute('href') || img.getAttribute('xlink:href');
                if(!source || source.startsWith('data:') || source.startsWith('#')) continue;
                let response = await fetch(source);
                if(!response.ok) return null;
                let file = await response.blob();
                let url = await new Promise((resolve, reject) => {
                    let reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(reader.error);
                    reader.readAsDataURL(file);
                });
                img.setAttribute(img.localName == 'img' ? 'src' : 'href', url);
            }

            let properties = ['display','position','box-sizing','overflow','opacity','visibility','background-color',
                'background-image','background-size','background-repeat','background-position','border-radius',
                'object-fit','object-position','mix-blend-mode','filter','align-items','justify-content','flex-direction',
                'margin','padding','border','box-shadow','transform-origin'];
            for(let node of [copy, ...copy.querySelectorAll('*')]) {
                if(node.ownerSVGElement) continue;
                let style = getComputedStyle(node);
                let rules = '';
                for(let key of properties) rules += key + ':' + style.getPropertyValue(key) + ';';
                if(node instanceof HTMLElement) rules += 'width:' + style.width + ';height:' + style.height + ';';
                node.style.cssText += ';' + rules;
            }

            let markup = new XMLSerializer().serializeToString(copy);
            let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="${width}" height="${height}">${markup}</foreignObject></svg>`;
            let image = new Image();
            image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
            await image.decode();
            ctx.drawImage(image, 0, 0, output.width, output.height);
            return output;
        }
        finally {
            host.remove();
        }
    },

    //chatgpt function
    paintText(text, scale) {
        //MEASURE THE BROWSER'S LINE BREAKS BEFORE RASTERIZING WITH THE LOADED FACE
        let layer = text.parentElement;
        let transform = layer.style.transform;
        layer.style.transform = 'none';
        let style = getComputedStyle(text);
        let box = text.getBoundingClientRect();
        let lines = [];
        let walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
        let range = document.createRange();
        while(walker.nextNode()) {
            let node = walker.currentNode;
            let index = 0;
            for(let char of node.data) {
                range.setStart(node, index);
                index += char.length;
                range.setEnd(node, index);
                let rect = range.getBoundingClientRect();
                if(!rect.width) continue;
                let line = lines[lines.length - 1];
                if(!line || Math.abs(line.top - rect.top) > 1) {
                    line = {top: rect.top, left: rect.left, value: ''};
                    lines.push(line);
                }
                line.left = Math.min(line.left, rect.left);
                line.value += char;
            }
        }

        let pad = Math.ceil(parseFloat(style.fontSize));
        let canvas = document.createElement('canvas');
        canvas.width = Math.ceil((box.width + pad * 2) * scale);
        canvas.height = Math.ceil((box.height + pad * 2) * scale);
        let pen = canvas.getContext('2d');
        pen.scale(scale, scale);
        pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        pen.textAlign = 'left';
        pen.direction = style.direction;
        pen.letterSpacing = style.letterSpacing;
        let boolGradient = style.backgroundImage.includes('gradient(');
        pen.fillStyle = boolGradient ? 'black' : style.webkitTextFillColor || style.color;
        pen.strokeStyle = boolGradient ? 'black' : style.webkitTextStrokeColor || style.color;
        let stroke = parseFloat(style.webkitTextStrokeWidth);
        if(stroke) pen.lineWidth = stroke;
        let shadow = style.textShadow.match(/^(rgba?\(.+?\)) ([-.\d]+)px ([-.\d]+)px ([.\d]+)px/);
        if(shadow) {
            pen.shadowColor = shadow[1];
            pen.shadowOffsetX = shadow[2] * scale;
            pen.shadowOffsetY = shadow[3] * scale;
            pen.shadowBlur = shadow[4] * scale;
        }
        let ascent = pen.measureText('Mg').fontBoundingBoxAscent ?? pad;
        for(let line of lines) {
            let value = line.value;
            if(style.textTransform == 'uppercase') value = value.toUpperCase();
            if(style.textTransform == 'lowercase') value = value.toLowerCase();
            if(style.textTransform == 'capitalize') value = value.replace(/(^|\s)\S/g, part => part.toUpperCase());
            let x = pad + line.left - box.left;
            let y = pad + line.top - box.top + ascent;
            if(stroke) pen.strokeText(value, x, y);
            pen.fillText(value, x, y);
        }
        let paint = document.createElement('div');
        paint.style.cssText = `position:absolute;left:-${pad}px;top:-${pad}px;width:${canvas.width/scale}px;height:${canvas.height/scale}px`;
        let bitmap = `url("${canvas.toDataURL()}")`;
        if(boolGradient) {
            paint.style.background = style.backgroundImage;
            paint.style.backgroundSize = box.width + 'px ' + box.height + 'px';
            paint.style.backgroundPosition = 'center';
            paint.style.mask = bitmap + ' 0 0 / 100% 100%';
        }
        else paint.style.background = bitmap + ' 0 0 / 100% 100%';
        text.style.width = box.width + 'px';
        text.style.height = box.height + 'px';
        text.style.background = 'none';
        if(style.position == 'static') text.style.position = 'relative';
        text.replaceChildren(paint);
        layer.style.transform = transform;
    }
};
