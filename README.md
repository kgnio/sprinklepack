# SprinklePack

A collection of 15 color themes for Visual Studio Code, designed around readability, visual consistency, and distinct color palettes.

[![Marketplace](https://img.shields.io/visual-studio-marketplace/v/kgnio.sprinklepack)](https://marketplace.visualstudio.com/items?itemName=kgnio.sprinklepack)
[![npm](https://img.shields.io/npm/v/sprinklepack)](https://www.npmjs.com/package/sprinklepack)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

## Features

- 7 dark and 8 light themes.
- Consistent syntax highlighting and editor interface colors.
- Semantic token color definitions.
- Integrated terminal color palettes.
- Color vision accessibility variants.

## Themes

### Dark Themes

| Theme | Preview |
|---|---|
| Pine Forest | ![Pine Forest](https://github.com/user-attachments/assets/0f2da1e8-dbcc-4bb4-83d6-e32ece51722a) |
| Cyber City | ![Cyber City](https://github.com/user-attachments/assets/6ff239dd-1bb3-4183-84b8-e7d035a6455d) |
| ChatGPT Theme | ![ChatGPT Theme](https://github.com/user-attachments/assets/3fd42cfc-9bc2-4401-a0b7-4ff6db18451b) |
| Darker Than Black | ![Darker Than Black](https://github.com/user-attachments/assets/76cee708-65d9-4f12-9f91-365ee4a1a01d) |
| Azure Noir | ![Azure Noir](https://github.com/user-attachments/assets/9c65ea06-b130-44a8-8fed-8dcf5a069edb) |
| Colorblind Dark | ![Colorblind Dark](https://github.com/user-attachments/assets/2362fa45-6762-4271-9b1a-12de06e3b960) |
| Colorblind Blind | ![Colorblind Blind](https://github.com/user-attachments/assets/b8d395b7-68fd-461f-9945-83c64be71243) |

### Light Themes

| Theme | Preview |
|---|---|
| Magnolia | ![Magnolia](https://github.com/user-attachments/assets/6185f459-6da9-4e30-94b9-25e4122b3381) |
| Ice | ![Ice](https://github.com/user-attachments/assets/ab2b5df7-cbb5-43a1-ac27-ebf17171cbfc) |
| Elf Dream | ![Elf Dream](https://github.com/user-attachments/assets/b2389e0f-d75e-4e07-aae0-9234d848be13) |
| Cupcake | ![Cupcake](https://github.com/user-attachments/assets/f1a51cfe-6b7e-4064-b8a7-6671fe7e4e43) |
| Colorblind Light | ![Colorblind Light](https://github.com/user-attachments/assets/af0b20ed-5786-4a1e-a4c5-4c78bc033353) |
| Sweet Lemon | ![Sweet Lemon](https://github.com/user-attachments/assets/84503246-58af-43f6-af77-acbc57f0fda8) |
| Lofi | ![Lofi](https://github.com/user-attachments/assets/8cbb55ea-1522-42a3-9ba7-c24146f5aeb8) |
| Glowing Sunset | ![Glowing Sunset](https://github.com/user-attachments/assets/e2980c40-e5f9-487c-9de4-0e94e8404223) |

Colorblind Dark and Colorblind Light are designed with color vision accessibility in mind. Colorblind Blind is an experimental red-and-green theme and is not intended as an accessible variant.

## Installation

Install SprinklePack from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=kgnio.sprinklepack) or using the VS Code CLI:

```bash
code --install-extension kgnio.sprinklepack
```

Open the color theme selector using `Ctrl+K Ctrl+T` and select your preferred theme.

## Development

```bash
git clone https://github.com/kgnio/sprinklepack.git
cd sprinklepack
npm install
code .
```

Press `F5` to launch the Extension Development Host.

Theme definitions are located in the `themes/` directory.

### Validation

```bash
npm test
npm run themes:check
```

### Packaging

```bash
npx @vscode/vsce package
```

## Contributing

Bug reports, feature requests, theme improvements, and pull requests are welcome through the project's GitHub repository.

## License

Distributed under the [MIT License](LICENSE).

Copyright (c) 2025 kgnio.