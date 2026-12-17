/**
 * #28 ハッカソン参加者アンケートのGoogleフォームを作るスクリプト
 *
 * 使い方
 * 1. https://script.google.com で「新しいプロジェクト」を作る
 * 2. このファイルの中身を全部貼り付けて保存する
 * 3. 関数 createSurveyForm を選んで「実行」する（最初だけ、Googleフォームを作る権限の確認が出る）
 * 4. 実行ログに、フォームの編集用URLと回答用URLが出る
 *
 * - 回答者のメールアドレスは集めない（匿名）
 * - 設問の文は #28 のコメントの案と同じ。直すときは #28 とこのファイルを両方直す
 * - 前回までに参加したことがない人は、B（これまでの作品）を飛ばす
 */
function createSurveyForm() {
  const form = FormApp.create('ハッカソン参加者アンケート（3分）');
  form
    .setDescription(
      '学内ハッカソンの作品について、3分ほどで答えられるアンケートです。\n' +
        '回答は集計して、発表と、作品にフィードバックを送り合うサイトの設計に使います。個人は特定しません。名前や学籍番号は聞きません。',
    )
    .setCollectEmail(false)
    .setLimitOneResponsePerUser(false)
    .setProgressBar(true)
    .setConfirmationMessage('ありがとうございました。結果は集計して、発表で紹介します。');

  // A. あなたについて
  form.addSectionHeaderItem().setTitle('A. あなたについて');
  form
    .addMultipleChoiceItem()
    .setTitle('1. 学年')
    .setChoiceValues(['1年', '2年', '3年', '4年', '大学院', '卒業生'])
    .setRequired(true);
  const times = form.addMultipleChoiceItem().setTitle('2. ハッカソンに参加した回数').setRequired(true);

  // B. これまでの作品（H1、H2）
  const pageB = form
    .addPageBreakItem()
    .setTitle('B. これまでの作品')
    .setHelpText('前回までに参加したときの作品について答えてください。');
  form
    .addMultipleChoiceItem()
    .setTitle('3. ハッカソンが終わったあと、その作品を直したり機能を足したりしましたか')
    .setChoiceValues(['1か月以内にした', '1か月より後にした', 'していない', '覚えていない'])
    .setRequired(true);
  form
    .addCheckboxItem()
    .setTitle('4. 3で「していない」を選んだ人：理由に近いものを選んでください（いくつでも）')
    .setChoiceValues([
      '時間がなかった',
      '直すところが思いつかなかった',
      '使ってくれる人がいなかった',
      '使った人の意見が手に入らなかった',
      'チームが解散した',
      'デプロイが止まった、お金がかかる',
      '作品に興味がなくなった',
    ])
    .showOtherOption(true);
  form
    .addMultipleChoiceItem()
    .setTitle('5. 作品は、ほかの人がURLを開いて使える状態にしていましたか')
    .setChoiceValues(['していた', 'していない', '終わったら止めた'])
    .setRequired(true);

  // C. 意見について（H3）
  const pageC = form.addPageBreakItem().setTitle('C. 意見について');
  form
    .addMultipleChoiceItem()
    .setTitle('6. 自分の作品を実際に使った人の意見を、どのくらい聞きたいですか')
    .setChoiceValues(['とても聞きたい', '少し聞きたい', 'どちらでもない', 'あまり聞きたくない'])
    .setRequired(true);
  form.addParagraphTextItem().setTitle('7. 審査員の講評と、使った人の意見は、どう違うと思いますか（任意）');

  // D. レビューを書くことについて（H4、H6）
  form.addPageBreakItem().setTitle('D. レビューを書くことについて');
  form
    .addMultipleChoiceItem()
    .setTitle('8. ほかのチームの作品を使って、意見を書いたことはありますか')
    .setChoiceValues(['ある', 'ない'])
    .setRequired(true);
  form
    .addMultipleChoiceItem()
    .setTitle('9. ほかのチームの作品にレビューを書くとしたら、1作品に何分までならかけられますか')
    .setChoiceValues(['2分', '5分', '10分', '15分以上', '書きたくない'])
    .setRequired(true);
  form
    .addMultipleChoiceItem()
    .setTitle('10. 次の仕組みについて、どう思いますか')
    .setHelpText('自分の作品に届いたレビューは、自分がほかの作品にレビューを書くと読めるようになります')
    .setChoiceValues(['いいと思う', 'どちらでもない', 'いやだ'])
    .setRequired(true);
  form
    .addMultipleChoiceItem()
    .setTitle('11. 10の仕組みで、どちらがいいですか')
    .setChoiceValues([
      '1件書けば、届いたレビューが全部読める',
      '1件書くごとに、届いたレビューが1件ずつ読める',
      'どちらでもない',
    ])
    .setRequired(true);
  form.addParagraphTextItem().setTitle('12. 10、11について、理由があれば（任意）');

  // E. 作品への組み込みについて（H5）
  form.addPageBreakItem().setTitle('E. 作品への組み込みについて');
  form
    .addMultipleChoiceItem()
    .setTitle('13. 自分の作品のHTMLに、次のような1行を入れるとしたら、どう思いますか')
    .setHelpText(
      '<script async src="…/widget.js" data-fbp-key="…"></script>\n' +
        '入れると、使った人が画面の上に付箋を貼ってレビューでき、どの画面で迷ったかも分かります。',
    )
    .setChoiceValues(['入れてもいい', '中身が分かれば入れてもいい', '入れたくない', '分からない'])
    .setRequired(true);
  form.addParagraphTextItem().setTitle('14. 13で「入れたくない」「分からない」を選んだ人：理由（任意）');

  // F. さいごに
  form.addPageBreakItem().setTitle('F. さいごに');
  form
    .addMultipleChoiceItem()
    .setTitle('15. このプラットフォームができたら、作品を登録してみたいですか')
    .setChoiceValues(['したい', 'たぶんする', 'たぶんしない', 'しない'])
    .setRequired(true);
  form.addParagraphTextItem().setTitle('16. そのほか、意見があれば（任意）');

  // 初めての人はBを飛ばしてCへ
  times.setChoices([
    times.createChoice('今回が初めて', pageC),
    times.createChoice('2回目', pageB),
    times.createChoice('3回以上', pageB),
  ]);

  Logger.log('編集用：' + form.getEditUrl());
  Logger.log('回答用：' + form.getPublishedUrl());
}
