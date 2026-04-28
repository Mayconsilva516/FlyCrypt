const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const app = express();
const upload = multer({ dest: 'uploads/' });

app.use(express.static('public'));
app.use(express.json());

function obfuscateLua(code) {
    const tokens = code.split(/(\s+|\b)/).filter(t => t.trim());
    const map = new Map();
    let varCount = 0;

    const obfuscated = code
        .replace(/--\[\[[\s\S]*?\]\]/g, '')
        .replace(/--.*$/gm, '')
        .replace(/\b(local\s+)?function\s+(\w+)/g, (match, local, name) => {
            const newName = `_f_${varCount++}`;
            map.set(name, newName);
            return (local || '') + 'function ' + newName;
        })
        .replace(/\bfunction\s+(\w+)\s*\(/g, (match, name) => {
            const newName = `_f_${varCount++}`;
            map.set(name, newName);
            return 'function ' + newName + '(';
        })
        .replace(/\b(\w+)\s*\(/g, (match, name) => {
            if (map.has(name)) {
                return map.get(name) + '(';
            }
            return match;
        })
        .replace(/\blocal\s+(\w+)\s*=/g, (match, name) => {
            if (!name.startsWith('_')) {
                const newName = `_v_${Math.random().toString(36).substr(2, 8)}`;
                map.set(name, newName);
                return `local ${newName}=`;
            }
            return match;
        })
        .replace(/'[^']*'/g, (match) => {
            return `'${Buffer.from(match.slice(1,-1)).toString('base64')}'`;
        })
        .replace(/"[^"]*"/g, (match) => {
            const decoded = match.slice(1,-1);
            if (decoded.length > 2) {
                return `"${Buffer.from(decoded).toString('base64')}"`;
            }
            return match;
        });

    const vars = Array.from(map.entries()).map(([k, v]) => `${v}="${k}"`).join(';');
    return `--[[${vars}]]\n` + obfuscated;
}

app.post('/obfuscate', upload.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    try {
        const code = fs.readFileSync(req.file.path, 'utf8');
        const obfuscated = obfuscateLua(code);
        
        fs.unlinkSync(req.file.path);
        
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', 'attachment; filename=obfuscated.lua');
        res.send(obfuscated);
    } catch (err) {
        fs.unlinkSync(req.file.path);
        res.status(500).json({ error: err.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));